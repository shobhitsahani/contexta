import { and, eq } from 'drizzle-orm';
import { hasUsableFreeChatKey, type Env } from '../../config/env.js';
import type { Db } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { llmKeys, providerKeys } from '../../db/schema.js';
import { decryptProviderKey, keyAad } from '../keys.js';
import { llmKeyAad } from './keyStore.js';

export interface WebSearchCredentials {
  provider: string;
  model: string;
  apiKey: string;
  keySource: 'server' | 'byok';
}

export type CredentialResolver = (
  userId: string,
  emailVerified: boolean,
) => Promise<WebSearchCredentials>;

const PROVIDER_ORDER = ['gemini', 'openai', 'anthropic'] as const;

function defaultModel(env: Env, provider: string): string {
  if (provider === 'openai') return env.OPENAI_DEFAULT_MODEL;
  if (provider === 'anthropic') return env.ANTHROPIC_DEFAULT_MODEL;
  return env.GEMINI_DEFAULT_MODEL;
}

/**
 * Picks the user's own key when one is stored, otherwise the server Gemini
 * free-tier key. Quota enforcement happens in QuotaService, not here.
 */
export function createCredentialResolver(options: {
  db: Db;
  env: Env;
  masterKey: Buffer;
}): CredentialResolver {
  const { db, env, masterKey } = options;

  return async (userId: string): Promise<WebSearchCredentials> => {
    const ordered = [
      env.FREE_CHAT_PROVIDER,
      ...PROVIDER_ORDER.filter((provider) => provider !== env.FREE_CHAT_PROVIDER),
    ];

    for (const provider of ordered) {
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
            eq(providerKeys.provider, provider),
          ),
        )
        .limit(1);
      const row = rows[0];
      if (!row) continue;
      try {
        const apiKey = decryptProviderKey(
          {
            ciphertext: row.ciphertext,
            iv: row.iv,
            authTag: row.authTag,
          },
          masterKey,
          keyAad(userId, provider),
        );
        return {
          provider,
          model: defaultModel(env, provider),
          apiKey,
          keySource: 'byok',
        };
      } catch {
        // A corrupted key is ignored; the user can replace it in settings.
      }
    }

    // Newer llm_keys table (Phase 5). Kept as a fallback while both stores exist.
    const current = await db
      .select({
        provider: llmKeys.provider,
        model: llmKeys.model,
        ciphertext: llmKeys.keyCiphertext,
        iv: llmKeys.keyIv,
        authTag: llmKeys.keyTag,
      })
      .from(llmKeys)
      .where(and(eq(llmKeys.userId, userId), eq(llmKeys.isActive, true)))
      .limit(1);
    const currentKey = current[0];
    if (currentKey) {
      try {
        const apiKey = decryptProviderKey(
          {
            ciphertext: currentKey.ciphertext,
            iv: currentKey.iv,
            authTag: currentKey.authTag,
          },
          masterKey,
          llmKeyAad(userId, currentKey.provider),
        );
        return {
          provider: currentKey.provider,
          model: currentKey.model,
          apiKey,
          keySource: 'byok',
        };
      } catch {
        // Fall through to the server key.
      }
    }

    // No key of the user's own: LLM_MOCK runs use the deterministic mock
    // strategy (mirrors chat credential resolution in resolver.ts).
    if (env.LLM_MOCK === '1') {
      return { provider: 'mock', model: 'mock', apiKey: 'mock', keySource: 'server' };
    }

    if (!hasUsableFreeChatKey(env)) {
      throw AppError.serverBusy();
    }

    return {
      provider: env.FREE_CHAT_PROVIDER,
      model: env.FREE_CHAT_MODEL,
      apiKey: env.FREE_CHAT_API_KEY,
      keySource: 'server',
    };
  };
}
