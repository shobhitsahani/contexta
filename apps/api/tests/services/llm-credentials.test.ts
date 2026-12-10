import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCredentialResolver } from '../../src/services/llm/credentials.js';
import { saveLlmKey } from '../../src/services/llm/keyStore.js';
import { testEnv } from '../helpers/app.js';
import { seedUser } from '../helpers/seed.js';
import { createTestDatabase, type TestDatabase } from '../helpers/testDb.js';

describe('web-search credential resolver', () => {
  let database: TestDatabase;
  const masterKey = Buffer.alloc(32, 5);

  beforeAll(async () => {
    database = await createTestDatabase();
  });

  afterAll(async () => {
    await database.close();
  });

  function resolver(envOverrides: Parameters<typeof testEnv>[0] = {}) {
    return createCredentialResolver({
      db: database.db,
      env: testEnv(envOverrides),
      masterKey,
    });
  }

  it('prefers a stored BYOK key even when LLM_MOCK=1', async () => {
    const user = await seedUser(database.db);
    await saveLlmKey(database.db, masterKey, user.id, {
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      apiKey: 'AIza-owner-key',
    });

    const result = await resolver({ LLM_MOCK: '1' })(user.id, true);

    expect(result).toMatchObject({
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      apiKey: 'AIza-owner-key',
      keySource: 'byok',
    });
  });

  it('uses the mock strategy when no BYOK key exists and LLM_MOCK=1', async () => {
    const user = await seedUser(database.db);

    const result = await resolver({ LLM_MOCK: '1' })(user.id, true);

    expect(result).toMatchObject({ provider: 'mock', keySource: 'server' });
  });

  it('uses the server key when no BYOK key exists and LLM_MOCK=0', async () => {
    const user = await seedUser(database.db);

    const result = await resolver({
      LLM_MOCK: '0',
      FREE_CHAT_API_KEY: 'server-free-key',
      FREE_CHAT_PROVIDER: 'gemini',
      FREE_CHAT_MODEL: 'gemini-3.5-flash-lite',
    })(user.id, true);

    expect(result).toMatchObject({
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      apiKey: 'server-free-key',
      keySource: 'server',
    });
  });
});
