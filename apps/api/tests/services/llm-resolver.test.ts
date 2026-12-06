import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolveChatCredentials } from '../../src/services/llm/resolver.js';
import { saveLlmKey } from '../../src/services/llm/keyStore.js';
import { testEnv } from '../helpers/app.js';
import { seedUser } from '../helpers/seed.js';
import { createTestDatabase, type TestDatabase } from '../helpers/testDb.js';

describe('chat credential resolver', () => {
  let database: TestDatabase;
  const masterKey = Buffer.alloc(32, 3);

  beforeAll(async () => {
    database = await createTestDatabase();
  });

  afterAll(async () => {
    await database.close();
  });

  it('uses the server key when no BYOK key exists', async () => {
    const user = await seedUser(database.db);
    const result = await resolveChatCredentials({
      db: database.db,
      env: testEnv({
        FREE_CHAT_API_KEY: 'server-free-key',
        FREE_CHAT_MODEL: 'gemini-2.5-flash',
        FREE_CHAT_PROVIDER: 'gemini',
      }),
      masterKey,
      userId: user.id,
      emailVerified: true,
      freeQuestionsRemaining: 5,
    });

    expect(result).toMatchObject({
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      apiKey: 'server-free-key',
      keySource: 'server',
    });
  });

  it('prefers a stored BYOK key even when the free quota is exhausted', async () => {
    const user = await seedUser(database.db);
    await saveLlmKey(database.db, masterKey, user.id, {
      provider: 'openai',
      model: 'gpt-4.1-mini',
      apiKey: 'sk-owner-key',
    });

    const result = await resolveChatCredentials({
      db: database.db,
      env: testEnv(),
      masterKey,
      userId: user.id,
      emailVerified: true,
      freeQuestionsRemaining: 0,
    });

    expect(result).toMatchObject({
      provider: 'openai',
      model: 'gpt-4.1-mini',
      apiKey: 'sk-owner-key',
      keySource: 'byok',
    });
  });

  it('throws QUOTA_EXHAUSTED_BYOK_REQUIRED when no free questions remain', async () => {
    const user = await seedUser(database.db);
    await expect(
      resolveChatCredentials({
        db: database.db,
        env: testEnv(),
        masterKey,
        userId: user.id,
        emailVerified: true,
        freeQuestionsRemaining: 0,
      }),
    ).rejects.toMatchObject({ code: 'QUOTA_EXHAUSTED_BYOK_REQUIRED' });
  });

  it('blocks the free tier for unverified email', async () => {
    const user = await seedUser(database.db);
    await expect(
      resolveChatCredentials({
        db: database.db,
        env: testEnv(),
        masterKey,
        userId: user.id,
        emailVerified: false,
        freeQuestionsRemaining: 5,
      }),
    ).rejects.toMatchObject({ code: 'EMAIL_NOT_VERIFIED' });
  });

  it('returns the deterministic mock when LLM_MOCK=1', async () => {
    const user = await seedUser(database.db);
    const result = await resolveChatCredentials({
      db: database.db,
      env: testEnv({ LLM_MOCK: '1' }),
      masterKey,
      userId: user.id,
      emailVerified: true,
      freeQuestionsRemaining: 0,
    });

    expect(result).toMatchObject({
      provider: 'mock',
      model: 'mock',
      keySource: 'server',
    });
  });
});
