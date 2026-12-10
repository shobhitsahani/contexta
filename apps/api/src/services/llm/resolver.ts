/**
 * Credential resolution for chat.
 *
 * Order: the user's own active key wins, then the server free-tier key. The
 * resolver never enforces the per-user question count or the global daily cap;
 * QuotaService does that before the call. It does refuse the free tier when the
 * caller reports no questions left, so the client gets the BYOK-required code.
 */

import { hasUsableFreeChatKey, type Env } from '../../config/env.js';
import type { Db } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { getActiveLlmKey, getLegacyProviderKey, type StoredLlmKey } from './keyStore.js';
import { defaultModelFor } from './models.js';

export interface ResolvedChatCredentials {
  provider: 'gemini' | 'openai' | 'anthropic' | 'openai_compatible' | 'mock';
  model: string;
  apiKey: string;
  baseUrl?: string;
  keySource: 'byok' | 'server';
  keyLast4?: string;
}

export interface ResolveChatCredentialsOptions {
  db: Db;
  env: Env;
  masterKey: Buffer;
  userId: string;
  emailVerified: boolean;
  /** From QuotaService. Omit when quota is not wired (tests/legacy). */
  freeQuestionsRemaining?: number;
  /** False when the global daily cap is reached. */
  serverAvailable?: boolean;
}

async function ownKey(
  options: ResolveChatCredentialsOptions,
): Promise<StoredLlmKey | null> {
  const active = await getActiveLlmKey(
    options.db,
    options.masterKey,
    options.userId,
  );
  if (active) return active;
  return getLegacyProviderKey(options.db, options.masterKey, options.userId);
}

export async function resolveChatCredentials(
  options: ResolveChatCredentialsOptions,
): Promise<ResolvedChatCredentials> {
  const { env } = options;
  const stored = await ownKey(options);

  if (stored) {
    return {
      provider: stored.provider,
      model: stored.model || defaultModelFor(env, stored.provider),
      apiKey: stored.apiKey,
      baseUrl: stored.baseUrl ?? undefined,
      keySource: 'byok',
      keyLast4: stored.keyLast4,
    };
  }

  if (env.LLM_MOCK === '1') {
    return {
      provider: 'mock',
      model: 'mock',
      apiKey: 'mock',
      keySource: 'server',
    };
  }

  if (!options.emailVerified) {
    throw AppError.emailNotVerified();
  }
  if (
    options.freeQuestionsRemaining !== undefined &&
    options.freeQuestionsRemaining <= 0
  ) {
    throw AppError.quotaExhausted();
  }
  if (options.serverAvailable === false) {
    throw AppError.serverBusy();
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
}
