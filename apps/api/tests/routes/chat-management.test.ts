import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { and, eq } from 'drizzle-orm';
import {
  chatDocuments,
  chats,
  documents,
  messages,
} from '../../src/db/schema.js';
import { createTestDatabase, type TestDatabase } from '../helpers/testDb.js';
import { createTestApp } from '../helpers/app.js';
import { authHeader, seedDocument, seedUser } from '../helpers/seed.js';
import {
  MemoryStorageService,
  setStorageService,
} from '../../src/services/storage.js';

describe('chat management', () => {
  let database: TestDatabase;
  let storage: MemoryStorageService;
  let user: Awaited<ReturnType<typeof seedUser>>;
  let otherUser: Awaited<ReturnType<typeof seedUser>>;
  let app: ReturnType<typeof createTestApp>['app'];

  beforeEach(async () => {
    database = await createTestDatabase();
    storage = new MemoryStorageService();
    setStorageService(storage);
    user = await seedUser(database.db, { email: 'owner@example.com' });
    otherUser = await seedUser(database.db, { email: 'other@example.com' });
    app = createTestApp({ db: database.db }).app;
  });

  afterEach(async () => {
    await database.close();
  });

  async function createChat(title: string, documentIds: string[] = []) {
    const res = await request(app)
      .post('/api/chats')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .send({ title, documentIds });
    expect(res.status).toBe(201);
    return res.body;
  }

  it('lists pinned chats first, then by updated time', async () => {
    const first = await createChat('First');
    const second = await createChat('Second');
    await createChat('Third');

    await request(app)
      .patch(`/api/chats/${first.id}`)
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .send({ pinned: true })
      .expect(200);

    // Touch the second chat so it is more recent than the third.
    await request(app)
      .patch(`/api/chats/${second.id}`)
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .send({ title: 'Second updated' })
      .expect(200);

    const res = await request(app)
      .get('/api/chats')
      .set(authHeader(user.id))
      .expect(200);
    expect(res.body.chats.map((chat: { title: string }) => chat.title)).toEqual([
      'First',
      'Second updated',
      'Third',
    ]);
    expect(res.body.chats[0].pinned).toBe(true);
  });

  it('filters by title and paginates with a cursor', async () => {
    for (let i = 0; i < 5; i += 1) {
      await createChat(`Project ${i}`);
    }
    await createChat('Unrelated');

    const filtered = await request(app)
      .get('/api/chats?q=project')
      .set(authHeader(user.id))
      .expect(200);
    expect(filtered.body.chats).toHaveLength(5);

    const pageOne = await request(app)
      .get('/api/chats?limit=2')
      .set(authHeader(user.id))
      .expect(200);
    expect(pageOne.body.chats).toHaveLength(2);
    expect(pageOne.body.nextCursor).toBeTruthy();

    const pageTwo = await request(app)
      .get(`/api/chats?limit=2&cursor=${encodeURIComponent(pageOne.body.nextCursor)}`)
      .set(authHeader(user.id))
      .expect(200);
    expect(pageTwo.body.chats).toHaveLength(2);
    const ids = new Set([
      ...pageOne.body.chats.map((chat: { id: string }) => chat.id),
      ...pageTwo.body.chats.map((chat: { id: string }) => chat.id),
    ]);
    expect(ids.size).toBe(4);
  });

  it('validates rename input and stores pinnedAt', async () => {
    const chat = await createChat('Old title');

    await request(app)
      .patch(`/api/chats/${chat.id}`)
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .send({ title: 'x'.repeat(81) })
      .expect(400);

    await request(app)
      .patch(`/api/chats/${chat.id}`)
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .send({ title: 'bad\u0000title' })
      .expect(400);

    const pinned = await request(app)
      .patch(`/api/chats/${chat.id}`)
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .send({ title: 'New title', pinned: true })
      .expect(200);
    expect(pinned.body.title).toBe('New title');
    expect(pinned.body.pinned).toBe(true);
    expect(pinned.body.pinnedAt).toBeTruthy();

    const unpinned = await request(app)
      .patch(`/api/chats/${chat.id}`)
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .send({ pinned: false })
      .expect(200);
    expect(unpinned.body.pinned).toBe(false);
    expect(unpinned.body.pinnedAt).toBeNull();
  });

  it('adds and removes documents with notice messages', async () => {
    const document = await seedDocument(database.db, user.id, {
      status: 'ready',
      name: 'policy.pdf',
    });
    const chat = await createChat('Docs');

    const added = await request(app)
      .post(`/api/chats/${chat.id}/documents`)
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .send({ documentIds: [document.id] })
      .expect(200);
    expect(added.body.documentIds).toEqual([document.id]);

    const afterAdd = await database.db
      .select()
      .from(messages)
      .where(and(eq(messages.chatId, chat.id), eq(messages.kind, 'notice')));
    expect(afterAdd).toHaveLength(1);
    expect(afterAdd[0]?.content).toContain('policy.pdf');

    await request(app)
      .delete(`/api/chats/${chat.id}/documents/${document.id}`)
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .expect(204);

    const links = await database.db
      .select()
      .from(chatDocuments)
      .where(eq(chatDocuments.chatId, chat.id));
    expect(links).toHaveLength(0);
  });

  it('refuses another user access to chat documents', async () => {
    const chat = await createChat('Private');
    const document = await seedDocument(database.db, user.id, {
      status: 'ready',
      name: 'private.pdf',
    });

    await request(app)
      .post(`/api/chats/${chat.id}/documents`)
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(otherUser.id))
      .send({ documentIds: [document.id] })
      .expect(404);

    await request(app)
      .delete(`/api/chats/${chat.id}/documents/${document.id}`)
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(otherUser.id))
      .expect(404);
  });

  it('does not expose another user document name when detaching an unowned document id', async () => {
    const chat = await createChat('Isolation');
    const secretDoc = await seedDocument(database.db, otherUser.id, {
      status: 'ready',
      name: 'secret-roadmap.pdf',
    });

    await request(app)
      .delete(`/api/chats/${chat.id}/documents/${secretDoc.id}`)
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .expect(204);

    const notices = await database.db
      .select()
      .from(messages)
      .where(and(eq(messages.chatId, chat.id), eq(messages.kind, 'notice')));
    expect(notices).toHaveLength(1);
    expect(notices[0]?.content).toBe('Document removed: document');
    expect(notices[0]?.content).not.toContain('secret-roadmap.pdf');
  });

  it('deletes unshared documents and their files, but keeps shared ones', async () => {
    const shared = await seedDocument(database.db, user.id, {
      status: 'ready',
      name: 'shared.pdf',
    });
    const unshared = await seedDocument(database.db, user.id, {
      status: 'ready',
      name: 'unshared.pdf',
    });
    await storage.upload(shared.storageKey, Buffer.from('shared'), 'text/plain');
    await storage.upload(unshared.storageKey, Buffer.from('unshared'), 'text/plain');

    const first = await createChat('First', [shared.id, unshared.id]);
    await createChat('Second', [shared.id]);

    await request(app)
      .delete(`/api/chats/${first.id}`)
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .expect(204);

    expect(await storage.exists(unshared.storageKey)).toBe(false);
    expect(await storage.exists(shared.storageKey)).toBe(true);

    const remainingDocs = await database.db
      .select()
      .from(chatDocuments)
      .where(eq(chatDocuments.chatId, first.id));
    expect(remainingDocs).toHaveLength(0);
  });

  it('is idempotent for repeated deletes of an owned chat', async () => {
    const chat = await createChat('Delete me');
    await request(app)
      .delete(`/api/chats/${chat.id}`)
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .expect(204);
    await request(app)
      .delete(`/api/chats/${chat.id}`)
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .expect(204);

    const rows = await database.db
      .select()
      .from(chats)
      .where(eq(chats.id, chat.id));
    expect(rows).toHaveLength(0);
  });

  it('returns message kind, status and web sources in history', async () => {
    const chat = await createChat('History');
    const [question] = await database.db
      .insert(messages)
      .values({
        chatId: chat.id,
        role: 'user',
        kind: 'question',
        content: 'What is the refund policy?',
      })
      .returning();
    if (!question) throw new Error('question not created');

    await database.db.insert(messages).values({
      chatId: chat.id,
      role: 'assistant',
      kind: 'not_in_doc',
      statusTag: 'NOT_IN_DOC',
      parentMessageId: question.id,
      content: 'This is not in your documents.',
    });
    await database.db.insert(messages).values({
      chatId: chat.id,
      role: 'assistant',
      kind: 'web_answer',
      parentMessageId: question.id,
      content: 'Refunds take 30 days.',
      sources: [
        { title: 'Refund policy', url: 'https://example.com/refunds' },
      ],
    });

    const res = await request(app)
      .get(`/api/chats/${chat.id}/messages`)
      .set(authHeader(user.id))
      .expect(200);

    expect(res.body.messages).toHaveLength(3);
    const [, notInDoc, webAnswer] = res.body.messages;
    expect(notInDoc).toMatchObject({
      kind: 'not_in_doc',
      statusTag: 'NOT_IN_DOC',
      parentMessageId: question.id,
      sources: [],
    });
    expect(webAnswer).toMatchObject({
      kind: 'web_answer',
      parentMessageId: question.id,
      sources: [],
      webSources: [
        { title: 'Refund policy', url: 'https://example.com/refunds' },
      ],
    });
  });

  it('scopes document reads and delete cleanup in chats to current userId (defense in depth)', async () => {
    const chat = await createChat('Defense');
    const foreignDoc = await seedDocument(database.db, otherUser.id, {
      status: 'ready',
      name: 'other-user-doc.pdf',
    });
    await storage.upload(foreignDoc.storageKey, Buffer.from('foreign secret'), 'text/plain');
    await database.db.insert(chatDocuments).values({
      chatId: chat.id,
      documentId: foreignDoc.id,
    });

    const chatRes = await request(app)
      .get(`/api/chats/${chat.id}`)
      .set(authHeader(user.id))
      .expect(200);
    expect(chatRes.body.documents).toEqual([]);

    const docsRes = await request(app)
      .get(`/api/chats/${chat.id}/documents`)
      .set(authHeader(user.id))
      .expect(200);
    expect(docsRes.body.documents).toEqual([]);

    await request(app)
      .delete(`/api/chats/${chat.id}`)
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(user.id))
      .expect(204);

    const remainingForeign = await database.db
      .select()
      .from(documents)
      .where(eq(documents.id, foreignDoc.id));
    expect(remainingForeign).toHaveLength(1);
    expect(await storage.exists(foreignDoc.storageKey)).toBe(true);
  });
});
