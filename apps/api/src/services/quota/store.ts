import { Redis } from 'ioredis';

/**
 * Tiny counter/lock store for quota decisions.
 *
 * Redis is used when configured; otherwise an in-memory map keeps local dev
 * and tests working. This is deliberately separate from the rate-limit store
 * because quota keys need arbitrary TTLs, reads and locks.
 */
export interface QuotaStore {
  increment(key: string, ttlMs: number): Promise<number>;
  decrement(key: string): Promise<void>;
  get(key: string): Promise<number | null>;
  set(key: string, value: number, ttlMs: number): Promise<void>;
  delete(key: string): Promise<void>;
  /** SET NX with a TTL. Returns true when the lock was acquired. */
  acquireLock(key: string, ttlMs: number): Promise<boolean>;
  releaseLock(key: string): Promise<void>;
  close?(): Promise<void>;
}

interface MemoryEntry {
  value: number;
  expiresAt: number;
}

export class MemoryQuotaStore implements QuotaStore {
  private readonly entries = new Map<string, MemoryEntry>();

  private read(key: string): MemoryEntry | null {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.entries.delete(key);
      return null;
    }
    return entry;
  }

  async increment(key: string, ttlMs: number): Promise<number> {
    const entry = this.read(key);
    if (!entry) {
      this.entries.set(key, { value: 1, expiresAt: Date.now() + ttlMs });
      return 1;
    }
    entry.value += 1;
    return entry.value;
  }

  async get(key: string): Promise<number | null> {
    return this.read(key)?.value ?? null;
  }

  async decrement(key: string): Promise<void> {
    const entry = this.read(key);
    if (!entry) return;
    entry.value = Math.max(0, entry.value - 1);
  }

  async set(key: string, value: number, ttlMs: number): Promise<void> {
    this.entries.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  async delete(key: string): Promise<void> {
    this.entries.delete(key);
  }

  async acquireLock(key: string, ttlMs: number): Promise<boolean> {
    if (this.read(key)) return false;
    this.entries.set(key, { value: 1, expiresAt: Date.now() + ttlMs });
    return true;
  }

  async releaseLock(key: string): Promise<void> {
    this.entries.delete(key);
  }

  async close(): Promise<void> {
    this.entries.clear();
  }
}

const INCREMENT_SCRIPT = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
return current
`;

export class RedisQuotaStore implements QuotaStore {
  constructor(private readonly client: Redis) {}

  async increment(key: string, ttlMs: number): Promise<number> {
    const value = Number(
      await this.client.eval(INCREMENT_SCRIPT, 1, key, String(ttlMs)),
    );
    return Number.isFinite(value) ? value : 0;
  }

  async get(key: string): Promise<number | null> {
    const value = await this.client.get(key);
    if (value === null) return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  async decrement(key: string): Promise<void> {
    await this.client.decr(key);
  }

  async set(key: string, value: number, ttlMs: number): Promise<void> {
    await this.client.set(key, String(value), 'PX', ttlMs);
  }

  async delete(key: string): Promise<void> {
    await this.client.del(key);
  }

  async acquireLock(key: string, ttlMs: number): Promise<boolean> {
    const result = await this.client.set(key, '1', 'PX', ttlMs, 'NX');
    return result === 'OK';
  }

  async releaseLock(key: string): Promise<void> {
    await this.client.del(key);
  }

  async close(): Promise<void> {
    await this.client.quit();
  }
}

export interface QuotaStoreOptions {
  redisUrl?: string;
  logger: { warn: (event: string, fields?: Record<string, unknown>) => void };
}

export function createQuotaStore(options: QuotaStoreOptions): QuotaStore {
  if (!options.redisUrl) {
    options.logger.warn('quota_store_memory_fallback', {
      reason: 'REDIS_URL not configured',
    });
    return new MemoryQuotaStore();
  }
  // Lazy import keeps the Redis dependency out of unit tests that never use it.
  const client = new Redis(options.redisUrl, {
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
  });
  client.on('error', (error: Error) => {
    options.logger.warn('quota_store_redis_error', { errorName: error.name });
  });
  return new RedisQuotaStore(client);
}
