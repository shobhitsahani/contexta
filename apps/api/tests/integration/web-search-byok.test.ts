import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LIMITS } from '@contexta/shared';
import { usageEvents } from '../../src/db/schema.js';
import {
  getUserTavilyKey,
  getWebSearchUsage,
  TAVILY_BYOK_USAGE_PROVIDER,
  type TavilyKeyValidator,
} from '../../src/services/search/index.js';
import { AppError } from '../../src/lib/errors.js';
import { createSettingsRouter } from '../../src/routes/settings/index.js';
import {
  createWebSearchRouter,
  createWebSearchUsageRouter,
} from '../../src/routes/webSearch/handler.js';
import type { WebSearchDB } from '../../src/routes/webSearch/drizzleWebSearch.js';
import type { QuotaService } from '../../src/services/quota/index.js';
import type { LLMProvider } from '../../src/services/llm/index.js';
import { parseMasterKey } from '../../src/services/keys.js';
import { authHeader, seedUser } from '../helpers/seed.js';
import { createTestApp, FakeProviderValidator } from '../helpers/app.js';
import { createTestDatabase, type TestDatabase } from '../helpers/testDb.js';
import express from 'express';

class FakeTavilyValidator implements TavilyKeyValidator {
  reject = false;
  calls: string[] = [];

  async validateKey(apiKey: string): Promise<void> {
    this.calls.push(apiKey);
    if (this.reject) {
      throw AppError.providerKeyInvalid();
    }
  }
}

describe('Tavily web search BYOK & 10-search limit', () => {
  let database: TestDatabase;
  let user: Awaited<ReturnType<typeof seedUser>>;
  const masterKey = parseMasterKey('a'.repeat(32));

  beforeEach(async () => {
    database = await createTestDatabase();
    user = await seedUser(database.db, { emailVerified: true });
  });

  afterEach(async () => {
    await database.close();
  });

  it('encrypts, stores, deletes Tavily key and never exposes it as an LLM key', async () => {
    const tavilyValidator = new FakeTavilyValidator();
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      (req as any).user = { id: user.id, emailVerified: true };
      next();
    });
    app.use(
      '/api/settings',
      createSettingsRouter({
        db: database.db,
        masterKey,
        providerValidator: new FakeProviderValidator(),
        tavilyValidator,
      }),
    );

    const initial = await request(app).get('/api/settings/web-search-key').expect(200);
    expect(initial.body).toEqual({ configured: false, createdAt: null });

    tavilyValidator.reject = true;
    await request(app)
      .put('/api/settings/web-search-key')
      .send({ apiKey: 'tvly-bad-key-123' })
      .expect(400);

    tavilyValidator.reject = false;
    const saved = await request(app)
      .put('/api/settings/web-search-key')
      .send({ apiKey: 'tvly-good-key-123456' })
      .expect(201);
    expect(saved.body.configured).toBe(true);
    expect(JSON.stringify(saved.body)).not.toContain('tvly-good-key');

    const statusAfterSave = await request(app)
      .get('/api/settings/web-search-key')
      .expect(200);
    expect(statusAfterSave.body.configured).toBe(true);
    expect(JSON.stringify(statusAfterSave.body)).not.toContain('tvly-good-key');

    expect(await getUserTavilyKey(database.db, masterKey, user.id)).toBe(
      'tvly-good-key-123456',
    );

    // Must not count as an LLM BYOK key in /api/usage
    const { app: fullApp } = createTestApp({ db: database.db });
    const usageRes = await request(fullApp)
      .get('/api/usage')
      .set(authHeader(user.id))
      .expect(200);
    expect(usageRes.body.hasOwnKey).toBe(false);

    await request(app).delete('/api/settings/web-search-key').expect(204);
    expect(await getUserTavilyKey(database.db, masterKey, user.id)).toBeNull();
  });

  it('caps free web searches at 10 and unlocks unlimited searches once Tavily key is saved', async () => {
    for (let i = 0; i < LIMITS.FREE_WEB_SEARCHES_PER_USER; i++) {
      await database.db.insert(usageEvents).values({
        userId: user.id,
        kind: 'web_search',
        provider: 'gemini',
        keySource: 'server',
      });
    }

    const usageBefore = await getWebSearchUsage(database.db, user.id);
    expect(usageBefore.freeSearchesUsed).toBe(10);
    expect(usageBefore.freeSearchesRemaining).toBe(0);
    expect(usageBefore.hasOwnTavilyKey).toBe(false);
    expect(usageBefore.keyRequired).toBe(true);

    const strategyCalls: Array<string | undefined> = [];
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      (req as any).user = { id: user.id, emailVerified: true };
      next();
    });
    const fakeDb: WebSearchDB = {
      getMessageWithChat: async () => ({
        message: {
          id: '00000000-0000-4000-8000-000000000011',
          chatId: '00000000-0000-4000-8000-000000000010',
          role: 'assistant',
          kind: 'not_in_doc',
          statusTag: 'NOT_IN_DOC',
          parentMessageId: '00000000-0000-4000-8000-000000000012',
          content: 'Not in doc',
          sources: null,
          provider: 'gemini',
          model: 'gemini-3.5-flash-lite',
          keySource: 'byok',
          createdAt: new Date(),
        },
        chat: {
          id: '00000000-0000-4000-8000-000000000010',
          userId: user.id,
          title: 'Chat',
        },
      }),
      getMessage: async () => null,
      findWebAnswer: async () => null,
      findQuestionFor: async () => ({
        id: '00000000-0000-4000-8000-000000000012',
        chatId: '00000000-0000-4000-8000-000000000010',
        role: 'user',
        kind: null,
        statusTag: null,
        parentMessageId: null,
        content: 'What is the weather?',
        sources: null,
        provider: null,
        model: null,
        keySource: null,
        createdAt: new Date(),
      }),
      getRecentMessages: async () => [],
      getDocumentTexts: async () => [],
      saveWebAnswer: async (input) => {
        await database.db.insert(usageEvents).values({
          userId: user.id,
          kind: 'web_search',
          provider: input.provider,
          keySource: input.keySource,
        });
      },
    };
    const fakeQuota = {
      reserve: async () => ({
        commit: async () => undefined,
        refund: async () => undefined,
        isCharged: true,
      }),
      getStatus: async () => ({
        freeQuestionsUsed: 0,
        freeQuestionsRemaining: 10,
        freeQuestionsCap: 10,
        hasByokKey: true,
        serverStatus: 'ok' as const,
      }),
    } as unknown as QuotaService;

    app.use(
      '/api/messages',
      createWebSearchRouter({
        db: fakeDb,
        quota: fakeQuota,
        resolveCredentials: async () => ({
          provider: 'gemini',
          model: 'gemini-3.5-flash-lite',
          apiKey: 'llm-key',
          keySource: 'byok',
        }),
        getProvider: () => ({}) as LLMProvider,
        getUserTavilyKey: (userId) => getUserTavilyKey(database.db, masterKey, userId),
        getWebSearchUsage: (userId) => getWebSearchUsage(database.db, userId),
        createStrategy: ({ userTavilyApiKey }) => {
          strategyCalls.push(userTavilyApiKey);
          return {
            id: 'test',
            async *answer() {
              yield { text: 'Sunny [1]' };
              yield { sources: [{ title: 'Weather', url: 'https://example.com' }] };
            },
          };
        },
      }),
    );
    app.use(
      '/api/web-search',
      createWebSearchUsageRouter({
        getWebSearchUsage: (userId) => getWebSearchUsage(database.db, userId),
      }),
    );
    app.use(
      '/api/settings',
      createSettingsRouter({
        db: database.db,
        masterKey,
        providerValidator: new FakeProviderValidator(),
        tavilyValidator: new FakeTavilyValidator(),
      }),
    );

    const blocked = await request(app)
      .post('/api/messages/00000000-0000-4000-8000-000000000011/web-search')
      .send({});
    expect(blocked.status).toBe(402);
    expect(blocked.body.error.code).toBe('WEB_SEARCH_KEY_REQUIRED');
    expect(strategyCalls).toHaveLength(0);

    await request(app)
      .put('/api/settings/web-search-key')
      .send({ apiKey: 'tvly-user-key-99999' })
      .expect(201);

    const allowed = await request(app)
      .post('/api/messages/00000000-0000-4000-8000-000000000011/web-search')
      .send({});
    expect(allowed.status).toBe(200);
    expect(allowed.text).toContain('Sunny [1]');
    expect(strategyCalls).toEqual(['tvly-user-key-99999']);

    // Verify usage endpoint reports key configured and remaining unchanged
    const usageRes = await request(app).get('/api/web-search/usage').expect(200);
    expect(usageRes.body.hasOwnTavilyKey).toBe(true);
    expect(usageRes.body.keyRequired).toBe(false);
    expect(TAVILY_BYOK_USAGE_PROVIDER).toBe('tavily-byok');
  });
});
