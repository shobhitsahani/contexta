import { and, count, eq, isNull, ne, or } from 'drizzle-orm';
import { LIMITS, type WebSearchUsage } from '@contexta/shared';
import type { Db } from '../../db/client.js';
import { providerKeys, usageEvents } from '../../db/schema.js';
import { AppError } from '../../lib/errors.js';
import { decryptProviderKey, keyAad } from '../keys.js';

export const TAVILY_PROVIDER = 'tavily';
export const TAVILY_BYOK_USAGE_PROVIDER = 'tavily-byok';

export interface TavilyKeyValidator {
  validateKey(apiKey: string): Promise<void>;
}

export interface HttpTavilyKeyValidatorOptions {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/** Validates a user-supplied Tavily API key against Tavily's search endpoint. */
export class HttpTavilyKeyValidator implements TavilyKeyValidator {
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: HttpTavilyKeyValidatorOptions = {}) {
    this.timeoutMs = options.timeoutMs ?? 8000;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async validateKey(apiKey: string): Promise<void> {
    let response: Response;
    try {
      response = await this.fetchImpl('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: apiKey,
          query: 'health check',
          max_results: 1,
          search_depth: 'basic',
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw AppError.providerUnavailable();
    }

    if (response.ok || response.status === 429) return;
    if (response.status === 400 || response.status === 401 || response.status === 403) {
      throw AppError.providerKeyInvalid();
    }
    if (response.status >= 500) {
      throw AppError.providerUnavailable();
    }
    throw AppError.providerKeyInvalid();
  }
}

export async function getUserTavilyKey(
  db: Db,
  masterKey: Buffer,
  userId: string,
): Promise<string | null> {
  const rows = await db
    .select({
      ciphertext: providerKeys.ciphertext,
      iv: providerKeys.iv,
      authTag: providerKeys.authTag,
    })
    .from(providerKeys)
    .where(
      and(
        eq(providerKeys.userId, userId),
        eq(providerKeys.provider, TAVILY_PROVIDER),
      ),
    )
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  try {
    return decryptProviderKey(
      {
        ciphertext: row.ciphertext,
        iv: row.iv,
        authTag: row.authTag,
      },
      masterKey,
      keyAad(userId, TAVILY_PROVIDER),
    );
  } catch {
    return null;
  }
}

export async function getWebSearchUsage(
  db: Db,
  userId: string,
  cap: number = LIMITS.FREE_WEB_SEARCHES_PER_USER,
): Promise<WebSearchUsage> {
  const [keyRows, countRows] = await Promise.all([
    db
      .select({ id: providerKeys.id })
      .from(providerKeys)
      .where(
        and(
          eq(providerKeys.userId, userId),
          eq(providerKeys.provider, TAVILY_PROVIDER),
        ),
      )
      .limit(1),
    db
      .select({ total: count() })
      .from(usageEvents)
      .where(
        and(
          eq(usageEvents.userId, userId),
          eq(usageEvents.kind, 'web_search'),
          or(
            isNull(usageEvents.provider),
            ne(usageEvents.provider, TAVILY_BYOK_USAGE_PROVIDER),
          ),
        ),
      ),
  ]);

  const hasOwnTavilyKey = keyRows.length > 0;
  const freeSearchesUsed = Number(countRows[0]?.total ?? 0);
  const freeSearchesRemaining = Math.max(0, cap - freeSearchesUsed);
  return {
    freeSearchesUsed,
    freeSearchesCap: cap,
    freeSearchesRemaining,
    hasOwnTavilyKey,
    keyRequired: !hasOwnTavilyKey && freeSearchesRemaining === 0,
  };
}
