import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createTestApp } from '../helpers/app.js';
import { authHeader, seedUser } from '../helpers/seed.js';
import { createTestDatabase, type TestDatabase } from '../helpers/testDb.js';
import { users } from '../../src/db/schema.js';
import {
  clearTestMailbox,
  recordTestEmail,
} from '../../src/auth/testMailbox.js';

describe('Phase 10 privacy acknowledgement', () => {
  let database: TestDatabase;
  let app: ReturnType<typeof createTestApp>['app'];

  beforeAll(async () => {
    database = await createTestDatabase();
    app = createTestApp({ db: database.db }).app;
  });

  afterAll(async () => {
    await database.close();
  });

  it('requires a session', async () => {
    await request(app)
      .post('/api/me/privacy-ack')
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(401);
  });

  it('records consent and returns the notice metadata', async () => {
    const user = await seedUser(database.db, { privacyConsentAt: null });

    const meBefore = await request(app)
      .get('/api/me')
      .set(authHeader(user.id))
      .expect(200);
    expect(meBefore.body.user.privacyConsentAt).toBeNull();
    expect(meBefore.body.privacy.text).toContain('Gemini');

    const ack = await request(app)
      .post('/api/me/privacy-ack')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .send({})
      .expect(200);
    expect(ack.body.privacyVersion).toBeTruthy();
    expect(ack.body.privacyConsentAt).toBeTruthy();

    const [row] = await database.db
      .select({
        privacyConsentAt: users.privacyConsentAt,
        privacyVersion: users.privacyVersion,
      })
      .from(users)
      .where(eq(users.id, user.id));
    expect(row?.privacyConsentAt).toBeInstanceOf(Date);
    expect(row?.privacyVersion).toBe(ack.body.privacyVersion);
  });

  it('blocks the first upload for a free-tier user without consent', async () => {
    const user = await seedUser(database.db, { privacyConsentAt: null });

    const res = await request(app)
      .post('/api/documents')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .attach('file', Buffer.from('Contexta privacy test document.'), 'notes.txt')
      .expect(403);

    expect(res.body.error.code).toBe('PRIVACY_ACK_REQUIRED');
  });

  it('does not block uploads after consent', async () => {
    const user = await seedUser(database.db);
    const res = await request(app)
      .post('/api/documents')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .attach('file', Buffer.from('Contexta upload after consent.'), 'notes.txt')
      .expect(201);

    expect(res.body.status).toBe('uploaded');
  });
});

describe('Phase 10 test mailbox', () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase();
    clearTestMailbox();
  });

  afterAll(async () => {
    clearTestMailbox();
    await database.close();
  });

  it('serves the last email in the test environment only', async () => {
    recordTestEmail({
      to: 'e2e@example.com',
      subject: 'Verify your Contexta email',
      text: 'Open http://localhost:3000/verify?token=test-token',
    });

    const testApp = createTestApp({ db: database.db }).app;
    const found = await request(testApp)
      .get('/api/test/last-email?email=e2e@example.com')
      .expect(200);
    expect(found.body.text).toContain('token=test-token');

    await request(testApp)
      .get('/api/test/last-email?email=missing@example.com')
      .expect(404);

    const productionApp = createTestApp({
      db: database.db,
      env: { NODE_ENV: 'production' },
    }).app;
    await request(productionApp)
      .get('/api/test/last-email?email=e2e@example.com')
      .expect(404);
  });
});
