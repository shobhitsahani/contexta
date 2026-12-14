import http from 'node:http';
import type net from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { resetEnv, setEnv } from '../../src/config/env.js';
import { createApp } from '../../src/app.js';
import { createSilentLogger } from '../../src/lib/logger.js';
import { MemoryRateLimitStore } from '../../src/middleware/rateLimit.js';
import { parseMasterKey } from '../../src/services/keys.js';
import { createTestApp, testEnv } from '../helpers/app.js';
import { authHeader, createTestSessionResolver, seedUser } from '../helpers/seed.js';
import { createTestDatabase, type TestDatabase } from '../helpers/testDb.js';

describe('settings llm-key routes', () => {
  let database: TestDatabase;
  let app: ReturnType<typeof createTestApp>['app'];
  let validator: ReturnType<typeof createTestApp>['validator'];

  beforeAll(async () => {
    database = await createTestDatabase();
    const created = createTestApp({ db: database.db });
    app = created.app;
    validator = created.validator;
  });

  afterAll(async () => {
    await database.close();
  });

  it('requires a session', async () => {
    await request(app)
      .put('/api/settings/llm-key')
      .set('Origin', 'http://localhost:3000')
      .send({ provider: 'gemini', model: 'gemini-2.5-flash', apiKey: 'AIza-test' })
      .expect(401);
  });

  it('validates, stores and returns only metadata', async () => {
    const user = await seedUser(database.db);

    const put = await request(app)
      .put('/api/settings/llm-key')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .send({
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        apiKey: 'AIza-secret-value-1234',
      })
      .expect(201);

    expect(validator.calls).toHaveLength(1);
    expect(put.body.key).toMatchObject({
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      keyLast4: '1234',
      baseUrl: null,
    });
    expect(JSON.stringify(put.body)).not.toContain('AIza-secret-value-1234');

    const get = await request(app)
      .get('/api/settings/llm-key')
      .set(authHeader(user.id))
      .expect(200);
    expect(get.body.keys).toHaveLength(1);
    expect(JSON.stringify(get.body)).not.toContain('AIza-secret-value-1234');
    expect(get.body.suggestions.gemini).toContain('gemini-3.5-flash-lite');
  });

  it('rejects an invalid body', async () => {
    const user = await seedUser(database.db);
    await request(app)
      .put('/api/settings/llm-key')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .send({ provider: 'gemini', apiKey: 'short' })
      .expect(400);
  });

  it('deletes the active key', async () => {
    const user = await seedUser(database.db);
    await request(app)
      .put('/api/settings/llm-key')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .send({
        provider: 'openai',
        model: 'gpt-4.1-mini',
        apiKey: 'sk-delete-me-9999',
      })
      .expect(201);

    await request(app)
      .delete('/api/settings/llm-key')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .expect(204);

    const get = await request(app)
      .get('/api/settings/llm-key')
      .set(authHeader(user.id))
      .expect(200);
    expect(get.body.keys).toEqual([]);
  });

  it('rejects private IPs, localhost and metadata URLs for openai_compatible endpoints', async () => {
    const user = await seedUser(database.db);
    for (const baseUrl of [
      'https://10.0.0.1/v1',
      'https://127.0.0.1/v1',
      'https://localhost/v1',
      'http://localhost:11434/v1',
      'https://169.254.169.254/latest',
      'https://[::1]/v1',
      'https://[fe80::1]/v1',
    ]) {
      const res = await request(app)
        .post('/api/settings/llm-key/test')
        .set('Origin', 'http://localhost:3000')
        .set(authHeader(user.id))
        .send({
          provider: 'openai_compatible',
          model: 'test-model',
          apiKey: 'sk-test-secret-1234',
          baseUrl,
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  describe('ALLOW_LOCAL_LLM_URLS opt-in', () => {
    const savedNodeEnv = process.env.NODE_ENV;
    let localServer: http.Server;
    let localPort: number;

    beforeAll(async () => {
      localServer = http.createServer((req, res) => {
        if (req.url === '/v1/models') {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ data: [] }));
          return;
        }
        res.writeHead(404);
        res.end();
      });
      await new Promise<void>((resolve) =>
        localServer.listen(0, '127.0.0.1', resolve),
      );
      localPort = (localServer.address() as net.AddressInfo).port;
    });

    afterEach(() => {
      process.env.NODE_ENV = savedNodeEnv;
      delete process.env.ALLOW_LOCAL_LLM_URLS;
      resetEnv();
    });

    afterAll(async () => {
      await new Promise<void>((resolve) => localServer.close(() => resolve()));
    });

    it('blocks localhost URLs by default in development', async () => {
      setEnv({ NODE_ENV: 'development', ALLOW_LOCAL_LLM_URLS: false });
      const user = await seedUser(database.db);
      const res = await request(app)
        .post('/api/settings/llm-key/test')
        .set('Origin', 'http://localhost:3000')
        .set(authHeader(user.id))
        .send({
          provider: 'openai_compatible',
          model: 'llama3.2',
          apiKey: 'sk-local-test-1234',
          baseUrl: `http://localhost:${localPort}/v1`,
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('allows localhost URLs in development when ALLOW_LOCAL_LLM_URLS=true while still blocking other private IPs', async () => {
      setEnv({ NODE_ENV: 'development', ALLOW_LOCAL_LLM_URLS: true });
      const user = await seedUser(database.db);

      const testRes = await request(app)
        .post('/api/settings/llm-key/test')
        .set('Origin', 'http://localhost:3000')
        .set(authHeader(user.id))
        .send({
          provider: 'openai_compatible',
          model: 'llama3.2',
          apiKey: 'sk-local-test-1234',
          baseUrl: `http://localhost:${localPort}/v1`,
        });
      expect(testRes.status).toBe(200);
      expect(testRes.body.ok).toBe(true);

      const putRes = await request(app)
        .put('/api/settings/llm-key')
        .set('Origin', 'http://localhost:3000')
        .set(authHeader(user.id))
        .send({
          provider: 'openai_compatible',
          model: 'llama3.2',
          apiKey: 'sk-local-test-1234',
          baseUrl: `http://localhost:${localPort}/v1`,
        });
      expect(putRes.status).toBe(201);

      const metadataRes = await request(app)
        .post('/api/settings/llm-key/test')
        .set('Origin', 'http://localhost:3000')
        .set(authHeader(user.id))
        .send({
          provider: 'openai_compatible',
          model: 'llama3.2',
          apiKey: 'sk-local-test-1234',
          baseUrl: 'http://169.254.169.254/latest',
        });
      expect(metadataRes.status).toBe(400);
      expect(metadataRes.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('ignores ALLOW_LOCAL_LLM_URLS=true and logs a warning when NODE_ENV=production', async () => {
      process.env.BETTER_AUTH_SECRET = 'p'.repeat(32);
      process.env.KEY_ENCRYPTION_SECRET = 'k'.repeat(32);
      process.env.DATABASE_URL = 'postgresql://localhost:5432/contexta';
      setEnv({
        NODE_ENV: 'production',
        GLOBAL_DAILY_QUESTION_CAP: 100,
        ALLOW_LOCAL_LLM_URLS: true,
      });

      const logger = createSilentLogger();
      const warnSpy = vi.spyOn(logger, 'warn');
      const prodApp = createApp({
        env: testEnv({
          NODE_ENV: 'production',
          GLOBAL_DAILY_QUESTION_CAP: 100,
          ALLOW_LOCAL_LLM_URLS: true,
        }),
        db: database.db,
        logger,
        sessionResolver: createTestSessionResolver(database.db),
        rateLimitStore: new MemoryRateLimitStore(),
        masterKey: parseMasterKey('k'.repeat(32)),
        providerValidator: { validate: async () => undefined },
      });

      const user = await seedUser(database.db);
      const res = await request(prodApp)
        .post('/api/settings/llm-key/test')
        .set('Origin', 'http://localhost:3000')
        .set(authHeader(user.id))
        .send({
          provider: 'openai_compatible',
          model: 'llama3.2',
          apiKey: 'sk-local-test-1234',
          baseUrl: `http://localhost:${localPort}/v1`,
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringMatching(/ALLOW_LOCAL_LLM_URLS/i),
        expect.any(Object),
      );
    });
  });
});
