import { Redis } from 'ioredis';
import type { MessageSource } from '@contexta/shared';

/**
 * Demo chat history is deliberately not stored in Postgres. Anonymous demo
 * visitors get a short-lived transcript keyed by their signed cookie, so a
 * demo session leaves no durable rows behind.
 */
export interface DemoHistoryMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources: MessageSource[] | null;
  createdAt: string;
}

export interface DemoHistoryStore {
  get(anonId: string): Promise<DemoHistoryMessage[]>;
  append(anonId: string, message: DemoHistoryMessage): Promise<void>;
  clear(anonId: string): Promise<void>;
  close?(): Promise<void>;
}

const MAX_MESSAGES = 20;

interface MemoryEntry {
  messages: DemoHistoryMessage[];
  expiresAt: number;
}

export class MemoryDemoHistoryStore implements DemoHistoryStore {
  private readonly entries = new Map<string, MemoryEntry>();

  constructor(private readonly ttlMs: number) {}

  private read(anonId: string): MemoryEntry | null {
    const entry = this.entries.get(anonId);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.entries.delete(anonId);
      return null;
    }
    return entry;
  }

  async get(anonId: string): Promise<DemoHistoryMessage[]> {
    return [...(this.read(anonId)?.messages ?? [])];
  }

  async append(anonId: string, message: DemoHistoryMessage): Promise<void> {
    const entry = this.read(anonId) ?? {
      messages: [],
      expiresAt: Date.now() + this.ttlMs,
    };
    entry.messages.push(message);
    if (entry.messages.length > MAX_MESSAGES) {
      entry.messages = entry.messages.slice(-MAX_MESSAGES);
    }
    entry.expiresAt = Date.now() + this.ttlMs;
    this.entries.set(anonId, entry);
  }

  async clear(anonId: string): Promise<void> {
    this.entries.delete(anonId);
  }

  async close(): Promise<void> {
    this.entries.clear();
  }
}

export class RedisDemoHistoryStore implements DemoHistoryStore {
  constructor(
    private readonly client: Redis,
    private readonly ttlSeconds: number,
  ) {}

  private key(anonId: string): string {
    return `demo:history:${anonId}`;
  }

  async get(anonId: string): Promise<DemoHistoryMessage[]> {
    const rows = await this.client.lrange(this.key(anonId), 0, -1);
    const messages: DemoHistoryMessage[] = [];
    for (const row of rows) {
      try {
        const parsed = JSON.parse(row) as DemoHistoryMessage;
        if (parsed && (parsed.role === 'user' || parsed.role === 'assistant')) {
          messages.push(parsed);
        }
      } catch {
        // Ignore a corrupt entry rather than breaking the demo.
      }
    }
    return messages;
  }

  async append(anonId: string, message: DemoHistoryMessage): Promise<void> {
    const key = this.key(anonId);
    const multi = this.client.multi();
    multi.rpush(key, JSON.stringify(message));
    multi.ltrim(key, -MAX_MESSAGES, -1);
    multi.expire(key, this.ttlSeconds);
    await multi.exec();
  }

  async clear(anonId: string): Promise<void> {
    await this.client.del(this.key(anonId));
  }

  async close(): Promise<void> {
    await this.client.quit();
  }
}

export interface DemoHistoryStoreOptions {
  redisUrl?: string;
  ttlSeconds: number;
  logger: { warn: (event: string, fields?: Record<string, unknown>) => void };
}

export function createDemoHistoryStore(
  options: DemoHistoryStoreOptions,
): DemoHistoryStore {
  if (!options.redisUrl) {
    options.logger.warn('demo_history_memory_fallback', {
      reason: 'REDIS_URL not configured',
    });
    return new MemoryDemoHistoryStore(options.ttlSeconds * 1000);
  }
  const client = new Redis(options.redisUrl, {
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
  });
  client.on('error', (error: Error) => {
    options.logger.warn('demo_history_redis_error', { errorName: error.name });
  });
  return new RedisDemoHistoryStore(client, options.ttlSeconds);
}
