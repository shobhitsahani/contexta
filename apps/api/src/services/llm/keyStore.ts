/**
 * BYOK storage on top of `llm_keys`.
 *
 * One key per provider per user. The model picker chooses which provider (and
 * therefore which key) answers a message. The plaintext key exists only in
 * memory for the duration of a request; the database stores AES-256-GCM
 * ciphertext, the IV, the auth tag and the last four characters for display.
 */

import { and, desc, eq } from 'drizzle-orm';
import type { LlmProvider } from '@contexta/shared';
import type { Db } from '../../db/client.js';
import { llmKeys, providerKeys } from '../../db/schema.js';
import {
  decryptProviderKey,
  encryptProviderKey,
  keyAad,
} from '../keys.js';

const LLM_AAD_PREFIX = 'contexta-llm-key:v1';

export interface SaveLlmKeyInput {
  provider: LlmProvider;
  model: string;
  apiKey: string;
  baseUrl?: string | null;
}

export interface StoredLlmKey {
  provider: LlmProvider;
  model: string;
  apiKey: string;
  baseUrl: string | null;
  keyLast4: string;
  source: 'llm_key' | 'legacy';
}

export interface LlmKeyMetadata {
  provider: LlmProvider;
  model: string;
  baseUrl: string | null;
  keyLast4: string;
  createdAt: Date;
  lastUsedAt: Date | null;
}

/** Binds ciphertext to the owner and provider so rows cannot be swapped. */
export function llmKeyAad(userId: string, provider: string): Buffer {
  return Buffer.from(`${LLM_AAD_PREFIX}:${userId}:${provider}`, 'utf8');
}

export function lastFour(apiKey: string): string {
  return apiKey.slice(-4);
}

export async function saveLlmKey(
  db: Db,
  masterKey: Buffer,
  userId: string,
  input: SaveLlmKeyInput,
): Promise<LlmKeyMetadata> {
  const encrypted = encryptProviderKey(
    input.apiKey,
    masterKey,
    llmKeyAad(userId, input.provider),
  );
  const baseUrl = input.baseUrl?.trim() || null;

  return db.transaction(async (tx) => {
    // One row per provider: saving a new key replaces that provider's key and
    // leaves every other provider's key untouched.
    await tx
      .delete(llmKeys)
      .where(
        and(
          eq(llmKeys.userId, userId),
          eq(llmKeys.provider, input.provider),
        ),
      );

    const [row] = await tx
      .insert(llmKeys)
      .values({
        userId,
        provider: input.provider,
        model: input.model.trim(),
        baseUrl,
        keyCiphertext: encrypted.ciphertext,
        keyIv: encrypted.iv,
        keyTag: encrypted.authTag,
        keyLast4: lastFour(input.apiKey),
        isActive: true,
      })
      .returning();

    return {
      provider: row.provider as LlmProvider,
      model: row.model,
      baseUrl: row.baseUrl,
      keyLast4: row.keyLast4,
      createdAt: row.createdAt,
      lastUsedAt: row.lastUsedAt,
    };
  });
}

export async function getActiveLlmKey(
  db: Db,
  masterKey: Buffer,
  userId: string,
): Promise<StoredLlmKey | null> {
  const rows = await db
    .select()
    .from(llmKeys)
    .where(and(eq(llmKeys.userId, userId), eq(llmKeys.isActive, true)))
    .orderBy(desc(llmKeys.createdAt))
    .limit(1);
  const row = rows[0];
  if (!row) return null;

  try {
    const apiKey = decryptProviderKey(
      {
        ciphertext: row.keyCiphertext,
        iv: row.keyIv,
        authTag: row.keyTag,
      },
      masterKey,
      llmKeyAad(userId, row.provider),
    );
    return {
      provider: row.provider as LlmProvider,
      model: row.model,
      apiKey,
      baseUrl: row.baseUrl,
      keyLast4: row.keyLast4,
      source: 'llm_key',
    };
  } catch {
    // A rotated master key must not crash chat. Treat the key as absent.
    return null;
  }
}

/**
 * The key the model picker selected. Returns null when that provider has no
 * saved key, so the caller can ask the user for one instead of silently
 * answering with a different model.
 */
export async function getLlmKeyForProvider(
  db: Db,
  masterKey: Buffer,
  userId: string,
  provider: string,
): Promise<StoredLlmKey | null> {
  const rows = await db
    .select()
    .from(llmKeys)
    .where(
      and(
        eq(llmKeys.userId, userId),
        eq(llmKeys.provider, provider),
        eq(llmKeys.isActive, true),
      ),
    )
    .limit(1);
  const row = rows[0];
  if (!row) return null;

  try {
    const apiKey = decryptProviderKey(
      {
        ciphertext: row.keyCiphertext,
        iv: row.keyIv,
        authTag: row.keyTag,
      },
      masterKey,
      llmKeyAad(userId, row.provider),
    );
    return {
      provider: row.provider as LlmProvider,
      model: row.model,
      apiKey,
      baseUrl: row.baseUrl,
      keyLast4: row.keyLast4,
      source: 'llm_key',
    };
  } catch {
    // A rotated master key must not crash chat. Treat the key as absent.
    return null;
  }
}

/**
 * Legacy `provider_keys` rows written by the old settings screen. Read-only
 * fallback so existing accounts keep working after the new endpoint ships.
 */
export async function getLegacyProviderKey(
  db: Db,
  masterKey: Buffer,
  userId: string,
): Promise<StoredLlmKey | null> {
  const rows = await db
    .select()
    .from(providerKeys)
    .where(eq(providerKeys.userId, userId))
    .limit(1);
  const row = rows[0];
  if (!row) return null;

  try {
    const apiKey = decryptProviderKey(
      {
        ciphertext: row.ciphertext,
        iv: row.iv,
        authTag: row.authTag,
      },
      masterKey,
      keyAad(userId, row.provider),
    );
    return {
      provider: row.provider as LlmProvider,
      model: '',
      apiKey,
      baseUrl: null,
      keyLast4: lastFour(apiKey),
      source: 'legacy',
    };
  } catch {
    return null;
  }
}

export async function listLlmKeys(
  db: Db,
  userId: string,
): Promise<LlmKeyMetadata[]> {
  const rows = await db
    .select({
      provider: llmKeys.provider,
      model: llmKeys.model,
      baseUrl: llmKeys.baseUrl,
      keyLast4: llmKeys.keyLast4,
      createdAt: llmKeys.createdAt,
      lastUsedAt: llmKeys.lastUsedAt,
    })
    .from(llmKeys)
    .where(and(eq(llmKeys.userId, userId), eq(llmKeys.isActive, true)))
    .orderBy(desc(llmKeys.createdAt));

  return rows.map((row) => ({
    provider: row.provider as LlmProvider,
    model: row.model,
    baseUrl: row.baseUrl,
    keyLast4: row.keyLast4,
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
  }));
}

export async function deleteLlmKeys(
  db: Db,
  userId: string,
  provider?: string,
): Promise<void> {
  await db
    .delete(llmKeys)
    .where(
      provider
        ? and(eq(llmKeys.userId, userId), eq(llmKeys.provider, provider))
        : eq(llmKeys.userId, userId),
    );
}

export async function markLlmKeyUsed(
  db: Db,
  userId: string,
): Promise<void> {
  await db
    .update(llmKeys)
    .set({ lastUsedAt: new Date() })
    .where(and(eq(llmKeys.userId, userId), eq(llmKeys.isActive, true)))
    .catch(() => undefined);
}
