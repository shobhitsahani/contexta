import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createTestApp,
} from '../helpers/app.js';
import { authHeader, seedUser } from '../helpers/seed.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../helpers/testDb.js';

describe('bookmark routes', () => {
  let database: TestDatabase;
  let app: ReturnType<typeof createTestApp>['app'];
  let alice: Awaited<ReturnType<typeof seedUser>>;
  let bob: Awaited<ReturnType<typeof seedUser>>;

  beforeEach(async () => {
    database = await createTestDatabase();
    alice = await seedUser(database.db, { email: 'alice@example.com' });
    bob = await seedUser(database.db, { email: 'bob@example.com' });
    app = createTestApp({ db: database.db }).app;
  });

  afterEach(async () => {
    await database.close();
  });

  async function createChat(userId: string, title = 'Chat'): Promise<string> {
    const response = await request(app)
      .post('/api/chats')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(userId))
      .send({ title });
    expect(response.status).toBe(201);
    return response.body.id as string;
  }

  it('requires authentication', async () => {
    const response = await request(app).get('/api/bookmarks');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
  });

  it('creates a bookmark and lists it with a chat count', async () => {
    const created = await request(app)
      .post('/api/bookmarks')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(alice.id))
      .send({ name: '  Research  ', description: 'Papers to revisit' });

    expect(created.status).toBe(201);
    expect(created.body.name).toBe('Research');
    expect(created.body.description).toBe('Papers to revisit');
    expect(created.body.position).toBe(0);
    expect(created.body.count).toBe(0);

    const list = await request(app)
      .get('/api/bookmarks')
      .set(authHeader(alice.id));
    expect(list.status).toBe(200);
    expect(list.body.bookmarks).toHaveLength(1);
    expect(list.body.bookmarks[0].id).toBe(created.body.id);
  });

  it('creates a bookmark already attached to an owned chat', async () => {
    const chatId = await createChat(alice.id);

    const created = await request(app)
      .post('/api/bookmarks')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(alice.id))
      .send({ name: 'Key decisions', chatId });

    expect(created.status).toBe(201);
    expect(created.body.count).toBe(1);

    const chat = await request(app)
      .get(`/api/chats/${chatId}`)
      .set(authHeader(alice.id));
    expect(chat.body.bookmarkIds).toEqual([created.body.id]);

    const list = await request(app)
      .get('/api/bookmarks')
      .set(authHeader(alice.id));
    expect(list.body.bookmarks[0].count).toBe(1);
  });

  it('rejects a duplicate name for the same user only', async () => {
    await request(app)
      .post('/api/bookmarks')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(alice.id))
      .send({ name: 'Research' });

    const duplicate = await request(app)
      .post('/api/bookmarks')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(alice.id))
      .send({ name: 'Research' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('BOOKMARK_NAME_TAKEN');

    const otherUser = await request(app)
      .post('/api/bookmarks')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(bob.id))
      .send({ name: 'Research' });
    expect(otherUser.status).toBe(201);
  });

  it('rejects attaching a new bookmark to another user chat', async () => {
    const bobChat = await createChat(bob.id);
    const response = await request(app)
      .post('/api/bookmarks')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(alice.id))
      .send({ name: 'Mine', chatId: bobChat });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('updates and reorders a bookmark', async () => {
    const first = await request(app)
      .post('/api/bookmarks')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(alice.id))
      .send({ name: 'First' });
    const second = await request(app)
      .post('/api/bookmarks')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(alice.id))
      .send({ name: 'Second' });

    const updated = await request(app)
      .patch(`/api/bookmarks/${first.body.id}`)
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(alice.id))
      .send({ name: 'First renamed', description: 'Now described', position: 5 });

    expect(updated.status).toBe(200);
    expect(updated.body.name).toBe('First renamed');
    expect(updated.body.description).toBe('Now described');
    expect(updated.body.position).toBe(5);

    const list = await request(app)
      .get('/api/bookmarks')
      .set(authHeader(alice.id));
    expect(list.body.bookmarks.map((row: { id: string }) => row.id)).toEqual([
      second.body.id,
      first.body.id,
    ]);
  });

  it('does not let another user update or delete a bookmark', async () => {
    const created = await request(app)
      .post('/api/bookmarks')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(alice.id))
      .send({ name: 'Private' });

    const patched = await request(app)
      .patch(`/api/bookmarks/${created.body.id}`)
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(bob.id))
      .send({ name: 'Hijacked' });
    expect(patched.status).toBe(404);

    await request(app)
      .delete(`/api/bookmarks/${created.body.id}`)
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(bob.id));

    const list = await request(app)
      .get('/api/bookmarks')
      .set(authHeader(alice.id));
    expect(list.body.bookmarks).toHaveLength(1);
  });

  it('replaces the bookmarks attached to a chat', async () => {
    const chatId = await createChat(alice.id);
    const first = await request(app)
      .post('/api/bookmarks')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(alice.id))
      .send({ name: 'One' });
    const second = await request(app)
      .post('/api/bookmarks')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(alice.id))
      .send({ name: 'Two' });

    const setOnce = await request(app)
      .put(`/api/chats/${chatId}/bookmarks`)
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(alice.id))
      .send({ bookmarkIds: [first.body.id, second.body.id] });
    expect(setOnce.status).toBe(200);
    expect(setOnce.body.bookmarkIds).toHaveLength(2);

    const setTwice = await request(app)
      .put(`/api/chats/${chatId}/bookmarks`)
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(alice.id))
      .send({ bookmarkIds: [second.body.id] });
    expect(setTwice.status).toBe(200);
    expect(setTwice.body.bookmarkIds).toEqual([second.body.id]);

    const chat = await request(app)
      .get(`/api/chats/${chatId}`)
      .set(authHeader(alice.id));
    expect(chat.body.bookmarkIds).toEqual([second.body.id]);
  });

  it('rejects bookmark ids the caller does not own', async () => {
    const chatId = await createChat(alice.id);
    const bobBookmark = await request(app)
      .post('/api/bookmarks')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(bob.id))
      .send({ name: "Bob's" });

    const response = await request(app)
      .put(`/api/chats/${chatId}/bookmarks`)
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(alice.id))
      .send({ bookmarkIds: [bobBookmark.body.id] });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('validates the request body', async () => {
    const empty = await request(app)
      .post('/api/bookmarks')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(alice.id))
      .send({ name: '   ' });
    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe('VALIDATION_ERROR');

    const nothing = await request(app)
      .patch(`/api/bookmarks/${crypto.randomUUID()}`)
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(alice.id))
      .send({});
    expect(nothing.status).toBe(400);
    expect(nothing.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('deletes a bookmark and detaches it from chats', async () => {
    const chatId = await createChat(alice.id);
    const created = await request(app)
      .post('/api/bookmarks')
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(alice.id))
      .send({ name: 'Temporary', chatId });

    const removed = await request(app)
      .delete(`/api/bookmarks/${created.body.id}`)
      .set('Origin', 'http://localhost:3000')
      .set(authHeader(alice.id));
    expect(removed.status).toBe(204);

    const chat = await request(app)
      .get(`/api/chats/${chatId}`)
      .set(authHeader(alice.id));
    expect(chat.body.bookmarkIds).toEqual([]);

    const list = await request(app)
      .get('/api/bookmarks')
      .set(authHeader(alice.id));
    expect(list.body.bookmarks).toEqual([]);
  });
});
