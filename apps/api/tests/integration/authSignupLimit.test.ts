import type { RequestHandler } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../helpers/app.js';
import { createTestDatabase, type TestDatabase } from '../helpers/testDb.js';

/**
 * Phase 8 abuse protection: new accounts are capped per IP per day, while
 * normal auth traffic keeps the per-minute limit.
 */
describe('signup per-IP limit', () => {
  let database: TestDatabase;
  let app: ReturnType<typeof createTestApp>['app'];

  const fakeAuth: RequestHandler = (_req, res) => {
    res.status(200).json({ ok: true });
  };

  beforeEach(async () => {
    database = await createTestDatabase();
    app = createTestApp({
      db: database.db,
      authHandler: fakeAuth,
      env: { SIGNUP_IP_RATE_LIMIT_MAX: 2 },
    }).app;
  });

  afterEach(async () => {
    await database.close();
  });

  it('blocks the third signup from the same IP but still allows sign in', async () => {
    await request(app).post('/api/auth/sign-up/email').send({}).expect(200);
    await request(app).post('/api/auth/sign-up/email').send({}).expect(200);

    const blocked = await request(app)
      .post('/api/auth/sign-up/email')
      .send({});
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');

    // Sign in is not part of the daily signup cap.
    await request(app).post('/api/auth/sign-in/email').send({}).expect(200);
  });
});
