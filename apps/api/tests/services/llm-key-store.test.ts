import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  deleteLlmKeys,
  getActiveLlmKey,
  listLlmKeys,
  saveLlmKey,
} from '../../src/services/llm/keyStore.js';
import { seedUser } from '../helpers/seed.js';
import { createTestDatabase, type TestDatabase } from '../helpers/testDb.js';

describe('llm key store', () => {
  let database: TestDatabase;
  const masterKey = Buffer.alloc(32, 7);

  beforeAll(async () => {
    database = await createTestDatabase();
  });

  afterAll(async () => {
    await database.close();
  });

  it('encrypts at rest and decrypts for the owner only', async () => {
    const user = await seedUser(database.db);
    const apiKey = `sk-test-${randomUUID()}`;

    const saved = await saveLlmKey(database.db, masterKey, user.id, {
      provider: 'openai',
      model: 'gpt-4.1-mini',
      apiKey,
    });

    expect(saved.keyLast4).toBe(apiKey.slice(-4));

    const stored = await getActiveLlmKey(database.db, masterKey, user.id);
    expect(stored?.apiKey).toBe(apiKey);
    expect(stored?.provider).toBe('openai');
    expect(stored?.model).toBe('gpt-4.1-mini');

    const raw = await database.client.query<{ text: string }>(
      "select encode(key_ciphertext, 'escape') as text from llm_keys where user_id = $1",
      [user.id],
    );
    expect(raw.rows[0]?.text).not.toContain(apiKey);
  });

  it('keeps exactly one active key per user', async () => {
    const user = await seedUser(database.db);
    await saveLlmKey(database.db, masterKey, user.id, {
      provider: 'openai',
      model: 'gpt-4.1-mini',
      apiKey: 'sk-first-0001',
    });
    await saveLlmKey(database.db, masterKey, user.id, {
      provider: 'anthropic',
      model: 'claude-sonnet-4-5',
      apiKey: 'sk-ant-second-0002',
    });

    const keys = await listLlmKeys(database.db, user.id);
    expect(keys).toHaveLength(1);
    expect(keys[0]?.provider).toBe('anthropic');

    const active = await getActiveLlmKey(database.db, masterKey, user.id);
    expect(active?.provider).toBe('anthropic');
  });

  it('returns null for a different master key instead of throwing', async () => {
    const user = await seedUser(database.db);
    await saveLlmKey(database.db, masterKey, user.id, {
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      apiKey: 'AIza-test-key',
    });

    const wrong = await getActiveLlmKey(
      database.db,
      Buffer.alloc(32, 9),
      user.id,
    );
    expect(wrong).toBeNull();
  });

  it('deletes every key for the user', async () => {
    const user = await seedUser(database.db);
    await saveLlmKey(database.db, masterKey, user.id, {
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      apiKey: 'AIza-test-key',
    });

    await deleteLlmKeys(database.db, user.id);
    expect(await listLlmKeys(database.db, user.id)).toEqual([]);
    expect(await getActiveLlmKey(database.db, masterKey, user.id)).toBeNull();
  });
});
