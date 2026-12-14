import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { hashPassword } from 'better-auth/crypto';
import {
  accounts,
  chatDocuments,
  chats,
  documents,
  messages,
  providerKeys,
  usage,
  users,
} from '../../src/db/schema.js';
import { createTestDatabase, type TestDatabase } from '../helpers/testDb.js';
import { createTestApp, RecordingEmailSender } from '../helpers/app.js';
import { authHeader, seedDocument, seedUser } from '../helpers/seed.js';
import {
  MemoryStorageService,
  setStorageService,
} from '../../src/services/storage.js';

describe('account deletion and export', () => {
  let database: TestDatabase;
  let storage: MemoryStorageService;
  let emailSender: RecordingEmailSender;
  let app: ReturnType<typeof createTestApp>['app'];

  beforeEach(async () => {
    database = await createTestDatabase();
    storage = new MemoryStorageService();
    setStorageService(storage);
    emailSender = new RecordingEmailSender();
    app = createTestApp({ db: database.db, emailSender }).app;
  });

  afterEach(async () => {
    await database.close();
  });

  async function seedPasswordUser(email = 'owner@example.com', password = 'correct horse battery') {
    const user = await seedUser(database.db, { email });
    await database.db.insert(accounts).values({
      id: `account-${user.id}`,
      userId: user.id,
      accountId: user.id,
      providerId: 'credential',
      password: await hashPassword(password),
    });
    return { user, password };
  }

  it('requires the password before deleting an account', async () => {
    const { user } = await seedPasswordUser();

    const missing = await request(app)
      .delete('/api/me')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .send({});
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('ACCOUNT_DELETE_CONFIRMATION_REQUIRED');

    const wrong = await request(app)
      .delete('/api/me')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .send({ password: 'not the password' });
    expect(wrong.status).toBe(403);
  });

  it('deletes the account, files, keys, chats, and messages', async () => {
    const { user, password } = await seedPasswordUser();
    const document = await seedDocument(database.db, user.id, {
      status: 'ready',
      name: 'private.pdf',
    });
    await storage.upload(document.storageKey, Buffer.from('private'), 'text/plain');
    const [chat] = await database.db
      .insert(chats)
      .values({ userId: user.id, title: 'Private chat' })
      .returning();
    if (!chat) throw new Error('chat not created');
    await database.db.insert(chatDocuments).values({
      chatId: chat.id,
      documentId: document.id,
    });
    await database.db.insert(messages).values({
      chatId: chat.id,
      role: 'user',
      content: 'secret question',
    });
    await database.db.insert(providerKeys).values({
      userId: user.id,
      provider: 'gemini',
      ciphertext: Buffer.from('cipher'),
      iv: Buffer.alloc(12, 1),
      authTag: Buffer.alloc(16, 2),
    });
    await database.db.insert(usage).values({ userId: user.id });

    const res = await request(app)
      .delete('/api/me')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .send({ password });
    expect(res.status).toBe(204);

    expect(await database.db.select().from(users).where(eq(users.id, user.id))).toHaveLength(0);
    expect(await database.db.select().from(chats).where(eq(chats.userId, user.id))).toHaveLength(0);
    expect(await database.db.select().from(messages).where(eq(messages.chatId, chat.id))).toHaveLength(0);
    expect(await database.db.select().from(documents).where(eq(documents.userId, user.id))).toHaveLength(0);
    expect(await database.db.select().from(providerKeys).where(eq(providerKeys.userId, user.id))).toHaveLength(0);
    expect(await storage.exists(document.storageKey)).toBe(false);
    expect(emailSender.messages).toHaveLength(1);
    expect(emailSender.messages[0]?.to).toBe('owner@example.com');
  });

  it('lets a Google-only account confirm by typing its email', async () => {
    const user = await seedUser(database.db, { email: 'google@example.com' });
    await database.db.insert(accounts).values({
      id: `account-${user.id}`,
      userId: user.id,
      accountId: 'google-id',
      providerId: 'google',
    });

    const wrong = await request(app)
      .delete('/api/me')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .send({ confirm: 'not-my-email@example.com' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.code).toBe('ACCOUNT_DELETE_CONFIRMATION_REQUIRED');

    const right = await request(app)
      .delete('/api/me')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .send({ confirm: 'google@example.com' });
    expect(right.status).toBe(204);
    expect(await database.db.select().from(users).where(eq(users.id, user.id))).toHaveLength(0);
  });

  it('exports chats and messages without key material', async () => {
    const user = await seedUser(database.db, { email: 'export@example.com' });
    const [chat] = await database.db
      .insert(chats)
      .values({ userId: user.id, title: 'Export me' })
      .returning();
    if (!chat) throw new Error('chat not created');
    await database.db.insert(messages).values({
      chatId: chat.id,
      role: 'user',
      content: 'hello export',
    });
    await database.db.insert(providerKeys).values({
      userId: user.id,
      provider: 'openai',
      ciphertext: Buffer.from('super-secret-ciphertext'),
      iv: Buffer.alloc(12, 1),
      authTag: Buffer.alloc(16, 2),
    });

    const res = await request(app)
      .get('/api/me/export')
      .set(authHeader(user.id))
      .expect(200);

    expect(res.headers['content-disposition']).toContain('contexta-export.json');
    expect(res.body.chats[0].title).toBe('Export me');
    expect(res.body.chats[0].messages[0].content).toBe('hello export');
    expect(JSON.stringify(res.body)).not.toContain('super-secret-ciphertext');
    expect(JSON.stringify(res.body)).not.toContain('ciphertext');
  });
});
