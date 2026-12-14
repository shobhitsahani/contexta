import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createTestApp } from '../helpers/app.js';
import { authHeader, seedUser } from '../helpers/seed.js';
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
});
