import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { documentPages, documents, jobs } from '../../src/db/schema.js';
import {
  recoverStuckIngestions,
  runIngest,
} from '../../src/services/ingest/pipeline.js';
import { FakeStorage } from '../helpers.js';
import { seedDocument, seedUser } from '../helpers/seed.js';
import { createTestDatabase, type TestDatabase } from '../helpers/testDb.js';

describe('ingestion pipeline (pages)', () => {
  let database: TestDatabase;
  let storage: FakeStorage;

  beforeAll(async () => {
    database = await createTestDatabase();
    storage = new FakeStorage();
  });

  afterAll(async () => {
    await database.close();
  });

  it('stores one page row per page and marks the document ready', async () => {
    const user = await seedUser(database.db);
    const document = await seedDocument(database.db, user.id, {
      status: 'uploaded',
      name: 'notes.txt',
    });
    await storage.upload(
      document.storageKey,
      Buffer.from('First paragraph.\n\nSecond paragraph with more words.'),
      'text/plain',
    );

    const result = await runIngest(document.id, {
      db: database.db,
      storage,
      embedder: null,
    });

    expect(result.status).toBe('ready');
    expect(result.pageCount).toBe(1);
    expect(result.tokenEstimate).toBeGreaterThan(0);

    const rows = await database.db
      .select()
      .from(documentPages)
      .where(eq(documentPages.documentId, document.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.pageNumber).toBe(1);
    expect(rows[0]?.text).toContain('First paragraph');

    const [saved] = await database.db
      .select()
      .from(documents)
      .where(eq(documents.id, document.id));
    expect(saved?.status).toBe('ready');
    expect(saved?.pageCount).toBe(1);
    expect(saved?.extractionMethod).toBe('text');
  });

  it('is idempotent for an already-ready document', async () => {
    const user = await seedUser(database.db);
    const document = await seedDocument(database.db, user.id, {
      status: 'ready',
      name: 'ready.txt',
    });
    await database.db
      .update(documents)
      .set({ pageCount: 1, tokenEstimate: 10 })
      .where(eq(documents.id, document.id));

    const result = await runIngest(document.id, {
      db: database.db,
      storage,
      embedder: null,
    });

    expect(result.status).toBe('ready');
    expect(result.pageCount).toBe(1);
  });

  it('marks unreadable files failed with a machine-readable code', async () => {
    const user = await seedUser(database.db);
    const document = await seedDocument(database.db, user.id, {
      status: 'uploaded',
      name: 'empty.txt',
    });
    await storage.upload(document.storageKey, Buffer.from('   '), 'text/plain');

    await expect(
      runIngest(document.id, { db: database.db, storage, embedder: null }),
    ).rejects.toMatchObject({ code: 'INGESTION_FAILED' });

    const [saved] = await database.db
      .select()
      .from(documents)
      .where(eq(documents.id, document.id));
    expect(saved?.status).toBe('failed');
    expect(saved?.errorCode).toBe('INGESTION_FAILED');
  });

  it('recovers processing documents and re-queues them', async () => {
    const user = await seedUser(database.db);
    const document = await seedDocument(database.db, user.id, {
      status: 'processing',
      name: 'stuck.txt',
    });

    const recovered = await recoverStuckIngestions(database.db);
    expect(recovered).toBeGreaterThanOrEqual(1);

    const [saved] = await database.db
      .select()
      .from(documents)
      .where(eq(documents.id, document.id));
    expect(saved?.status).toBe('uploaded');

    const queued = await database.db
      .select()
      .from(jobs)
      .where(eq(jobs.documentId, document.id));
    expect(queued.some((job) => job.status === 'queued')).toBe(true);
  });
});
