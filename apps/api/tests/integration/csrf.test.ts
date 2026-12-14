import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, testEnv } from '../helpers/app.js';
import { authHeader, seedUser } from '../helpers/seed.js';
import { createTestDatabase, type TestDatabase } from '../helpers/testDb.js';

describe('CSRF origin verification middleware', () => {
  const webOrigin = testEnv().WEB_ORIGIN;
  let database: TestDatabase;
  let app: ReturnType<typeof createTestApp>['app'];
  let user: Awaited<ReturnType<typeof seedUser>>;

  beforeEach(async () => {
    database = await createTestDatabase();
    user = await seedUser(database.db, { email: 'csrf@example.com' });
    app = createTestApp({ db: database.db }).app;
  });

  afterEach(async () => {
    await database.close();
  });

  it('rejects mutating /api requests with a foreign Origin with 403', async () => {
    for (const method of ['post', 'put', 'patch', 'delete'] as const) {
      const agent = request(app);
      const res = await agent[method](
        '/api/chats/00000000-0000-4000-8000-000000000001',
      )
        .set(authHeader(user.id))
        .set('Origin', 'https://evil.example')
        .send({ title: 'Attack' });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }
  });

  it('rejects mutating /api requests with missing Origin and missing Referer with 403', async () => {
    const res = await request(app)
      .post('/api/chats')
      .set(authHeader(user.id))
      .send({ title: 'No Origin' });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('rejects mutating /api requests with missing Origin and foreign Referer with 403', async () => {
    const res = await request(app)
      .patch('/api/chats/00000000-0000-4000-8000-000000000001')
      .set(authHeader(user.id))
      .set('Referer', 'https://evil.example/page')
      .send({ title: 'Attack' });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('rejects empty or null Origin even if valid Referer is present', async () => {
    const emptyOrigin = await request(app)
      .post('/api/chats')
      .set(authHeader(user.id))
      .set('Origin', '')
      .set('Referer', `${webOrigin}/dashboard`)
      .send({ title: 'Empty Origin' });
    expect(emptyOrigin.status).toBe(403);

    const nullOrigin = await request(app)
      .post('/api/chats')
      .set(authHeader(user.id))
      .set('Origin', 'null')
      .set('Referer', `${webOrigin}/dashboard`)
      .send({ title: 'Null Origin' });
    expect(nullOrigin.status).toBe(403);
  });

  it('allows mutating /api requests with the configured WEB_ORIGIN', async () => {
    const res = await request(app)
      .post('/api/chats')
      .set(authHeader(user.id))
      .set('Origin', webOrigin)
      .send({ title: 'Legitimate' });

    expect(res.status).toBe(201);
    expect(res.body.title).toBe('Legitimate');
  });

  it('allows mutating /api requests when Origin is absent and Referer matches WEB_ORIGIN', async () => {
    const res = await request(app)
      .post('/api/chats')
      .set(authHeader(user.id))
      .set('Referer', `${webOrigin}/dashboard`)
      .send({ title: 'From Referer' });

    expect(res.status).toBe(201);
    expect(res.body.title).toBe('From Referer');
  });

  it('allows GET requests under /api without Origin or Referer', async () => {
    const res = await request(app)
      .get('/api/chats')
      .set(authHeader(user.id));

    expect(res.status).toBe(200);
  });

  it('exempts /api/auth/* from the custom Origin check', async () => {
    const res = await request(app)
      .post('/api/auth/sign-in/email')
      .send({ email: 'nobody@example.com', password: 'wrong' });

    expect(res.status).not.toBe(403);
  });
});
