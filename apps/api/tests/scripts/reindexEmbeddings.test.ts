import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { chunks as chunksTable, documentPages } from '../../src/db/schema.js';
import {
  parseReindexArgs,
  reindexDocuments,
} from '../../src/scripts/reindex-embeddings.js';
import type { VectorRecordInput, VectorStore } from '../../src/services/vector/index.js';
import { seedDocument, seedUser } from '../helpers/seed.js';
import { createTestDatabase, type TestDatabase } from '../helpers/testDb.js';

describe('parseReindexArgs', () => {
  it('parses defaults and all supported flags', () => {
    expect(parseReindexArgs([], 'models/gemini-embedding-2')).toEqual({
      dryRun: false,
      targetModel: 'gemini-embedding-2',
      batchSize: 64,
    });

    expect(
      parseReindexArgs(
        [
          '--dry-run',
          '--document-id',
          'doc-1',
          '--user-id',
          'user-1',
          '--model',
          'models/gemini-embedding-001',
          '--limit',
          '10',
          '--batch-size',
          '200',
          '--concurrency',
          '2',
        ],
        'gemini-embedding-2',
      ),
    ).toEqual({
      dryRun: true,
      documentId: 'doc-1',
      userId: 'user-1',
      targetModel: 'gemini-embedding-001',
      limit: 10,
      batchSize: 64,
      concurrency: 2,
    });
  });

  it('rejects unknown flags and invalid values', () => {
    expect(() => parseReindexArgs(['--bogus'], 'gemini-embedding-2')).toThrow(
      /Unknown option/,
    );
    expect(() => parseReindexArgs(['--limit', '0'], 'gemini-embedding-2')).toThrow(
      /positive integer/,
    );
    expect(() => parseReindexArgs(['--document-id'], 'gemini-embedding-2')).toThrow(
      /requires a value/,
    );
    expect(() => parseReindexArgs(['--concurrency', 'abc'], 'gemini-embedding-2')).toThrow(
      /positive integer/,
    );
  });
});

describe('reindexDocuments', () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase();
    await database.client.exec(`
      CREATE TABLE IF NOT EXISTS "chunks" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "document_id" uuid NOT NULL REFERENCES "documents"("id") ON DELETE CASCADE,
        "user_id" uuid,
        "chunk_index" integer NOT NULL,
        "page" integer DEFAULT 1 NOT NULL,
        "content" text NOT NULL,
        "token_count" integer NOT NULL,
        "embedding" text
      );
    `);
  });

  beforeEach(async () => {
    await database.client.exec(`
      TRUNCATE TABLE "chunks", "document_pages", "documents", "user" CASCADE;
    `);
  });

  afterAll(async () => {
    await database.close();
  });

  it('dry-run scans ready documents without calling embedder or mutating DB/vectors', async () => {
    const user = await seedUser(database.db, { email: 'dryrun@example.com' });
    const docWithPages = await seedDocument(database.db, user.id, {
      status: 'ready',
      name: 'Handbook.pdf',
    });
    const docWithoutPages = await seedDocument(database.db, user.id, {
      status: 'ready',
      name: 'LegacyNoPages.pdf',
    });
    await seedDocument(database.db, user.id, {
      status: 'processing',
      name: 'InFlight.pdf',
    });

    await database.db.insert(documentPages).values({
      documentId: docWithPages.id,
      pageNumber: 1,
      text: 'All employees receive 20 days of paid vacation annually.',
      tokenEstimate: 12,
    });
    await database.db.insert(chunksTable).values({
      documentId: docWithPages.id,
      userId: user.id,
      chunkIndex: 0,
      page: 1,
      content: 'OLD CHUNK',
      tokenCount: 2,
      embedding: null,
    });

    const embedBatchSpy = vi.fn();
    const deleteDocSpy = vi.fn();
    const upsertSpy = vi.fn();

    const vectorStore: VectorStore = {
      mode: 'pinecone',
      upsertDocumentChunks: upsertSpy,
      async query() {
        return [];
      },
      deleteDocument: deleteDocSpy,
      async deleteNamespace() {},
    };

    const report = await reindexDocuments(
      {
        db: database.db,
        embedder: {
          dimension: 768,
          model: 'gemini-embedding-2',
          embed: vi.fn(),
          embedBatch: embedBatchSpy,
        },
        vectorStore,
      },
      {
        dryRun: true,
        targetModel: 'gemini-embedding-2',
      },
    );

    expect(report.dryRun).toBe(true);
    expect(report.documentsScanned).toBe(2);
    expect(report.documentsReindexed).toBe(0);
    expect(report.documentsSkipped).toBe(1);
    expect(report.documentsFailed).toBe(0);
    expect(report.totalChunks).toBe(1);
    expect(report.details.find((d) => d.documentId === docWithPages.id)?.action).toBe(
      'would_reindex',
    );
    expect(report.details.find((d) => d.documentId === docWithoutPages.id)?.action).toBe(
      'skipped_no_pages',
    );
    expect(embedBatchSpy).not.toHaveBeenCalled();
    expect(deleteDocSpy).not.toHaveBeenCalled();
    expect(upsertSpy).not.toHaveBeenCalled();

    const existing = await database.db
      .select()
      .from(chunksTable)
      .where(eq(chunksTable.documentId, docWithPages.id));
    expect(existing[0].content).toBe('OLD CHUNK');
  });

  it('re-indexes Pinecone vectors with titles and embeddingModel while keeping Postgres embedding NULL', async () => {
    const user = await seedUser(database.db, { email: 'live-pinecone@example.com' });
    const doc = await seedDocument(database.db, user.id, {
      status: 'ready',
      name: 'Security Policy.pdf',
    });
    await database.db.insert(documentPages).values({
      documentId: doc.id,
      pageNumber: 1,
      text: 'Rotate API credentials every 90 days without exception.',
      tokenEstimate: 12,
    });

    const capturedTitles: Array<string[] | undefined> = [];
    const deletedDocs: string[] = [];
    const upsertedRecords: VectorRecordInput[] = [];

    const vectorStore: VectorStore = {
      mode: 'pinecone',
      async deleteDocument(_ns, docId) {
        deletedDocs.push(docId);
      },
      async upsertDocumentChunks(_ns, _docId, records) {
        upsertedRecords.push(...records);
      },
      async query() {
        return [];
      },
      async deleteNamespace() {},
    };

    const report = await reindexDocuments(
      {
        db: database.db,
        vectorStore,
        embedder: {
          dimension: 768,
          model: 'models/gemini-embedding-2',
          async embed() {
            return Array.from({ length: 768 }, () => 0.1);
          },
          async embedBatch(texts, titles) {
            capturedTitles.push(titles);
            return texts.map(() => Array.from({ length: 768 }, () => 0.25));
          },
        },
      },
      {
        dryRun: false,
        targetModel: 'models/gemini-embedding-2',
      },
    );

    expect(report.documentsReindexed).toBe(1);
    expect(report.documentsFailed).toBe(0);
    expect(report.vectorStoreMode).toBe('pinecone');
    expect(capturedTitles[0]).toEqual(['Security Policy.pdf']);
    expect(deletedDocs).toEqual([doc.id]);
    expect(upsertedRecords[0].embeddingModel).toBe('gemini-embedding-2');

    const rows = await database.db
      .select()
      .from(chunksTable)
      .where(eq(chunksTable.documentId, doc.id));
    expect(rows).toHaveLength(1);
    expect(rows[0].embedding).toBeNull();
    expect(rows[0].content).toContain('Rotate API credentials');
  });

  it('keeps existing chunks and vectors untouched when embedder fails and redacts API keys', async () => {
    const user = await seedUser(database.db, { email: 'fail-safe@example.com' });
    const doc = await seedDocument(database.db, user.id, {
      status: 'ready',
      name: 'Contract.pdf',
    });
    await database.db.insert(documentPages).values({
      documentId: doc.id,
      pageNumber: 1,
      text: 'Governing law is Delaware.',
      tokenEstimate: 6,
    });
    await database.db.insert(chunksTable).values({
      documentId: doc.id,
      userId: user.id,
      chunkIndex: 0,
      page: 1,
      content: 'PRESERVED CHUNK',
      tokenCount: 3,
      embedding: null,
    });

    const deleteDocSpy = vi.fn();
    const vectorStore: VectorStore = {
      mode: 'pinecone',
      deleteDocument: deleteDocSpy,
      async upsertDocumentChunks() {},
      async query() {
        return [];
      },
      async deleteNamespace() {},
    };

    const report = await reindexDocuments(
      {
        db: database.db,
        vectorStore,
        embedder: {
          dimension: 768,
          model: 'gemini-embedding-2',
          async embed() {
            throw new Error('boom');
          },
          async embedBatch() {
            throw new Error('request failed https://example.com?key=TOP_SECRET_999');
          },
        },
      },
      {
        dryRun: false,
        targetModel: 'gemini-embedding-2',
      },
    );

    expect(report.documentsFailed).toBe(1);
    expect(report.documentsReindexed).toBe(0);
    expect(report.details[0].action).toBe('failed');
    expect(report.details[0].error).toContain('key=[REDACTED]');
    expect(report.details[0].error).not.toContain('TOP_SECRET_999');
    expect(deleteDocSpy).not.toHaveBeenCalled();

    const rows = await database.db
      .select()
      .from(chunksTable)
      .where(eq(chunksTable.documentId, doc.id));
    expect(rows).toHaveLength(1);
    expect(rows[0].content).toBe('PRESERVED CHUNK');
  });

  it('re-indexes into Postgres chunks.embedding when vectorStore is null and respects filters', async () => {
    const userA = await seedUser(database.db, { email: 'user-a-reindex@example.com' });
    const userB = await seedUser(database.db, { email: 'user-b-reindex@example.com' });
    const docA = await seedDocument(database.db, userA.id, {
      status: 'ready',
      name: 'UserA.txt',
    });
    const docB = await seedDocument(database.db, userB.id, {
      status: 'ready',
      name: 'UserB.txt',
    });
    await database.db.insert(documentPages).values([
      {
        documentId: docA.id,
        pageNumber: 1,
        text: 'Alpha content for pgvector storage.',
        tokenEstimate: 8,
      },
      {
        documentId: docB.id,
        pageNumber: 1,
        text: 'Beta content must be excluded by userId filter.',
        tokenEstimate: 10,
      },
    ]);

    const report = await reindexDocuments(
      {
        db: database.db,
        vectorStore: null,
        embedder: {
          dimension: 768,
          model: 'gemini-embedding-2',
          async embed() {
            return Array.from({ length: 768 }, () => 0.3);
          },
          async embedBatch(texts) {
            return texts.map(() => Array.from({ length: 768 }, () => 0.5));
          },
        },
      },
      {
        dryRun: false,
        targetModel: 'gemini-embedding-2',
        userId: userA.id,
        limit: 1,
      },
    );

    expect(report.vectorStoreMode).toBe('pgvector');
    expect(report.documentsScanned).toBe(1);
    expect(report.documentsReindexed).toBe(1);

    const rowsA = await database.db
      .select()
      .from(chunksTable)
      .where(eq(chunksTable.documentId, docA.id));
    expect(rowsA).toHaveLength(1);
    expect(rowsA[0].embedding).toHaveLength(768);
    expect(rowsA[0].embedding?.[0]).toBe(0.5);

    const rowsB = await database.db
      .select()
      .from(chunksTable)
      .where(eq(chunksTable.documentId, docB.id));
    expect(rowsB).toHaveLength(0);
  });

  it('requires embedder in live mode', async () => {
    await expect(
      reindexDocuments(
        { db: database.db },
        { dryRun: false, targetModel: 'gemini-embedding-2' },
      ),
    ).rejects.toThrow(/embedder is required/i);
  });

  it('rejects empty targetModel and preserves vectorStoreMode during dry-run without a client', async () => {
    await expect(
      reindexDocuments(
        { db: database.db },
        { dryRun: true, targetModel: '   ' },
      ),
    ).rejects.toThrow(/targetModel must be non-empty/i);

    const report = await reindexDocuments(
      { db: database.db, vectorStore: null, vectorStoreMode: 'pinecone' },
      { dryRun: true, targetModel: 'gemini-embedding-2' },
    );
    expect(report.vectorStoreMode).toBe('pinecone');
    expect(report.documentsScanned).toBe(0);
  });

  it('upserts before pruning stale chunks when pruneDocumentChunks is supported and skips prune on upsert failure', async () => {
    const user = await seedUser(database.db, { email: 'safe-prune@example.com' });
    const doc = await seedDocument(database.db, user.id, {
      status: 'ready',
      name: 'SafePrune.pdf',
    });
    await database.db.insert(documentPages).values({
      documentId: doc.id,
      pageNumber: 1,
      text: 'Upsert must happen before pruning trailing vectors.',
      tokenEstimate: 9,
    });
    await database.db.insert(chunksTable).values({
      documentId: doc.id,
      userId: user.id,
      chunkIndex: 0,
      page: 1,
      content: 'EXISTING DB CHUNK',
      tokenCount: 3,
      embedding: null,
    });

    const callOrder: string[] = [];
    const deleteDocSpy = vi.fn();
    const pruneSpy = vi.fn(async (_ns: string, _docId: string, keep: number) => {
      callOrder.push(`prune:${keep}`);
    });
    const vectorStore: VectorStore = {
      mode: 'pinecone',
      deleteDocument: deleteDocSpy,
      pruneDocumentChunks: pruneSpy,
      async upsertDocumentChunks() {
        callOrder.push('upsert');
      },
      async query() {
        return [];
      },
      async deleteNamespace() {},
    };

    const okReport = await reindexDocuments(
      {
        db: database.db,
        vectorStore,
        embedder: {
          dimension: 768,
          model: 'gemini-embedding-2',
          async embed() {
            return Array.from({ length: 768 }, () => 0.1);
          },
          async embedBatch(texts) {
            return texts.map(() => Array.from({ length: 768 }, () => 0.2));
          },
        },
      },
      { dryRun: false, targetModel: 'gemini-embedding-2' },
    );

    expect(okReport.documentsReindexed).toBe(1);
    expect(callOrder).toEqual(['upsert', 'prune:1']);
    expect(deleteDocSpy).not.toHaveBeenCalled();

    pruneSpy.mockClear();
    const failStore: VectorStore = {
      ...vectorStore,
      async upsertDocumentChunks() {
        throw new Error('pinecone unavailable');
      },
    };
    const failReport = await reindexDocuments(
      {
        db: database.db,
        vectorStore: failStore,
        embedder: {
          dimension: 768,
          model: 'gemini-embedding-2',
          async embed() {
            return Array.from({ length: 768 }, () => 0.1);
          },
          async embedBatch(texts) {
            return texts.map(() => Array.from({ length: 768 }, () => 0.2));
          },
        },
      },
      { dryRun: false, targetModel: 'gemini-embedding-2' },
    );
    expect(failReport.documentsFailed).toBe(1);
    expect(pruneSpy).not.toHaveBeenCalled();
    expect(deleteDocSpy).not.toHaveBeenCalled();
  });
});
