import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetEnv, setEnv } from '../../../src/config/env.js';
import { runIngest } from '../../../src/services/ingest/pipeline.js';
import { runIngestionPipeline } from '../../../src/services/ingestion/pipeline.js';
import { MemoryStorageService } from '../../../src/services/storage.js';
import {
  detectEmbeddingModelMismatch,
  getVectorStoreFromEnv,
  resetVectorStoreCache,
  type VectorRecordInput,
  type VectorStore,
} from '../../../src/services/vector/index.js';
import {
  createPineconeVectorStore,
  type PineconeModelMismatchEvent,
  type PineconeNamespaceClient,
} from '../../../src/services/vector/pinecone.js';
import { seedDocument, seedUser } from '../../helpers/seed.js';
import { createTestDatabase } from '../../helpers/testDb.js';

afterEach(() => {
  vi.restoreAllMocks();
  resetEnv();
  resetVectorStoreCache();
});

describe('detectEmbeddingModelMismatch', () => {
  it('flags explicit mixing of gemini-embedding-001 and gemini-embedding-2', () => {
    expect(
      detectEmbeddingModelMismatch('gemini-embedding-2', ['gemini-embedding-001', 'gemini-embedding-2']),
    ).toEqual({
      hasMismatch: true,
      expectedModel: 'gemini-embedding-2',
      mismatchedModels: ['gemini-embedding-001'],
      untaggedCount: 0,
    });

    expect(
      detectEmbeddingModelMismatch('gemini-embedding-001', ['models/gemini-embedding-2']),
    ).toEqual({
      hasMismatch: true,
      expectedModel: 'gemini-embedding-001',
      mismatchedModels: ['gemini-embedding-2'],
      untaggedCount: 0,
    });
  });

  it('normalizes models/ prefix and treats matching versions as compatible', () => {
    expect(
      detectEmbeddingModelMismatch('models/gemini-embedding-2', ['gemini-embedding-2']),
    ).toEqual({
      hasMismatch: false,
      expectedModel: 'gemini-embedding-2',
      mismatchedModels: [],
      untaggedCount: 0,
    });
  });

  it('flags untagged legacy vectors only when querying with gemini-embedding-2', () => {
    expect(detectEmbeddingModelMismatch('gemini-embedding-2', [undefined, null])).toEqual({
      hasMismatch: true,
      expectedModel: 'gemini-embedding-2',
      mismatchedModels: [],
      untaggedCount: 2,
    });

    expect(detectEmbeddingModelMismatch('gemini-embedding-001', [undefined, ''])).toEqual({
      hasMismatch: false,
      expectedModel: 'gemini-embedding-001',
      mismatchedModels: [],
      untaggedCount: 2,
    });
  });
});

describe('Pinecone metadata stamping and mismatch guard', () => {
  function makeMockClient(overrides: Partial<PineconeNamespaceClient> = {}): PineconeNamespaceClient {
    return {
      async upsert() {},
      async query() {
        return { matches: [] };
      },
      async listPaginated() {
        return { vectors: [] };
      },
      async deleteMany() {},
      async deleteAll() {},
      ...overrides,
    };
  }

  it('stamps normalized embeddingModel in Pinecone metadata without raw text', async () => {
    let capturedMeta: Record<string, unknown> | undefined;
    const store = createPineconeVectorStore({
      apiKey: 'pc-test',
      indexName: 'idx',
      embeddingModel: 'models/gemini-embedding-2',
      getNamespaceClient: () =>
        makeMockClient({
          async upsert(options) {
            capturedMeta = options.records[0].metadata as Record<string, unknown>;
          },
        }),
    });

    await store.upsertDocumentChunks('user-1', 'doc-1', [
      { documentId: 'doc-1', chunkIndex: 0, page: 1, values: [0.1, 0.2] },
    ]);

    expect(capturedMeta).toEqual({
      documentId: 'doc-1',
      chunkIndex: 0,
      page: 1,
      embeddingModel: 'gemini-embedding-2',
    });
  });

  it('rejects mixed embedding models within a single upsert batch', async () => {
    const events: PineconeModelMismatchEvent[] = [];
    const upsertSpy = vi.fn();
    const store = createPineconeVectorStore({
      apiKey: 'pc-test',
      indexName: 'idx',
      embeddingModel: 'gemini-embedding-2',
      onModelMismatch: (e) => events.push(e),
      getNamespaceClient: () => makeMockClient({ upsert: upsertSpy }),
    });

    await expect(
      store.upsertDocumentChunks('user-1', 'doc-mix', [
        { documentId: 'doc-mix', chunkIndex: 0, page: 1, values: [0.1], embeddingModel: 'gemini-embedding-2' },
        { documentId: 'doc-mix', chunkIndex: 1, page: 1, values: [0.2], embeddingModel: 'gemini-embedding-001' },
      ]),
    ).rejects.toThrow(/Embedding model mismatch during upsert/);

    expect(upsertSpy).not.toHaveBeenCalled();
    expect(events).toHaveLength(1);
    expect(events[0].mismatchedModels).toEqual(['gemini-embedding-001']);
  });

  it('rejects partially tagged upsert batches even when store has no configured embeddingModel', async () => {
    const upsertSpy = vi.fn();
    const store = createPineconeVectorStore({
      apiKey: 'pc-test',
      indexName: 'idx',
      onModelMismatch: () => {},
      getNamespaceClient: () => makeMockClient({ upsert: upsertSpy }),
    });

    await expect(
      store.upsertDocumentChunks('user-1', 'doc-partial', [
        { documentId: 'doc-partial', chunkIndex: 0, page: 1, values: [0.1], embeddingModel: 'gemini-embedding-2' },
        { documentId: 'doc-partial', chunkIndex: 1, page: 1, values: [0.2] },
      ]),
    ).rejects.toThrow(/Embedding model mismatch during upsert/);

    expect(upsertSpy).not.toHaveBeenCalled();
  });

  it('warns on mismatched query hits ranked below topK and prunes only stale chunk indices', async () => {
    const events: PineconeModelMismatchEvent[] = [];
    const deletedBatches: string[][] = [];
    const store = createPineconeVectorStore({
      apiKey: 'pc-test',
      indexName: 'idx',
      embeddingModel: 'gemini-embedding-2',
      onModelMismatch: (e) => events.push(e),
      getNamespaceClient: () =>
        makeMockClient({
          async query() {
            return {
              matches: [
                {
                  id: 'doc-1#0',
                  score: 0.95,
                  metadata: { documentId: 'doc-1', chunkIndex: 0, page: 1, embeddingModel: 'gemini-embedding-2' },
                },
                {
                  id: 'doc-2#0',
                  score: 0.1,
                  metadata: { documentId: 'doc-2', chunkIndex: 0, page: 1, embeddingModel: 'gemini-embedding-001' },
                },
              ],
            };
          },
          async listPaginated() {
            return {
              vectors: [
                { id: 'doc-1#0' },
                { id: 'doc-1#1' },
                { id: 'doc-1#2' },
                { id: 'doc-10#9' },
              ],
            };
          },
          async deleteMany(opts) {
            deletedBatches.push(opts.ids);
          },
        }),
    });

    const matches = await store.query(['user-1'], ['doc-1', 'doc-2'], [0.1], 1);
    expect(matches).toHaveLength(1);
    expect(matches[0].documentId).toBe('doc-1');
    expect(events).toHaveLength(1);
    expect(events[0].mismatchedModels).toEqual(['gemini-embedding-001']);

    await store.pruneDocumentChunks!('user-1', 'doc-1', 2);
    expect(deletedBatches).toEqual([['doc-1#2']]);
  });

  it('warns by default and throws in strictModelMatch on upsert vs store mismatch', async () => {
    const events: PineconeModelMismatchEvent[] = [];
    const storeWarn = createPineconeVectorStore({
      apiKey: 'pc-test',
      indexName: 'idx',
      embeddingModel: 'gemini-embedding-2',
      onModelMismatch: (e) => events.push(e),
      getNamespaceClient: () => makeMockClient(),
    });

    await storeWarn.upsertDocumentChunks('user-1', 'doc-1', [
      { documentId: 'doc-1', chunkIndex: 0, page: 1, values: [0.1], embeddingModel: 'gemini-embedding-001' },
    ]);
    expect(events).toHaveLength(1);
    expect(events[0].operation).toBe('upsert');

    const storeStrict = createPineconeVectorStore({
      apiKey: 'pc-test',
      indexName: 'idx',
      embeddingModel: 'gemini-embedding-2',
      strictModelMatch: true,
      onModelMismatch: () => {},
      getNamespaceClient: () => makeMockClient(),
    });

    await expect(
      storeStrict.upsertDocumentChunks('user-1', 'doc-1', [
        { documentId: 'doc-1', chunkIndex: 0, page: 1, values: [0.1], embeddingModel: 'gemini-embedding-001' },
      ]),
    ).rejects.toThrow(/db:reindex-embeddings/);
  });

  it('warns via console.warn or onModelMismatch when query hits mismatch or are untagged for v2', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const storeDefaultWarn = createPineconeVectorStore({
      apiKey: 'pc-test',
      indexName: 'idx',
      embeddingModel: 'gemini-embedding-2',
      getNamespaceClient: () =>
        makeMockClient({
          async query() {
            return {
              matches: [
                {
                  id: 'doc-1#0',
                  score: 0.88,
                  metadata: { documentId: 'doc-1', chunkIndex: 0, page: 1, embeddingModel: 'gemini-embedding-001' },
                },
                {
                  id: 'doc-2#0',
                  score: 0.77,
                  metadata: { documentId: 'doc-2', chunkIndex: 0, page: 1 },
                },
              ],
            };
          },
        }),
    });

    const matches = await storeDefaultWarn.query(['user-1'], ['doc-1', 'doc-2'], [0.1], 5);
    expect(matches).toHaveLength(2);
    expect(matches[0].embeddingModel).toBe('gemini-embedding-001');
    expect(matches[1].embeddingModel).toBeUndefined();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    const logged = JSON.parse(warnSpy.mock.calls[0][0] as string);
    expect(logged.event).toBe('embedding_model_mismatch');
    expect(logged.mismatchedModels).toEqual(['gemini-embedding-001']);
    expect(logged.untaggedCount).toBe(1);

    // Rollback check: querying untagged legacy vectors with 001 emits no warning
    warnSpy.mockClear();
    const store001 = createPineconeVectorStore({
      apiKey: 'pc-test',
      indexName: 'idx',
      embeddingModel: 'gemini-embedding-001',
      getNamespaceClient: () =>
        makeMockClient({
          async query() {
            return {
              matches: [{ id: 'doc-2#0', score: 0.77, metadata: { documentId: 'doc-2', chunkIndex: 0, page: 1 } }],
            };
          },
        }),
    });
    await store001.query(['user-1'], ['doc-2'], [0.1], 5);
    expect(warnSpy).not.toHaveBeenCalled();

    // Strict mode throws on query mismatch
    const storeStrict = createPineconeVectorStore({
      apiKey: 'pc-test',
      indexName: 'idx',
      embeddingModel: 'gemini-embedding-2',
      strictModelMatch: true,
      onModelMismatch: () => {},
      getNamespaceClient: () =>
        makeMockClient({
          async query() {
            return {
              matches: [
                {
                  id: 'doc-1#0',
                  score: 0.9,
                  metadata: { documentId: 'doc-1', chunkIndex: 0, page: 1, embeddingModel: 'gemini-embedding-001' },
                },
              ],
            };
          },
        }),
    });
    await expect(storeStrict.query(['user-1'], ['doc-1'], [0.1], 5)).rejects.toThrow(
      /Embedding model mismatch during query/,
    );
  });

  it('recreates cached Pinecone store when EMBEDDING_MODEL changes', () => {
    setEnv({
      VECTOR_STORE: 'pinecone',
      PINECONE_API_KEY: 'pc-test-key',
      PINECONE_INDEX: 'contexta-idx',
      EMBEDDING_MODEL: 'gemini-embedding-001',
    });
    const storeA = getVectorStoreFromEnv();

    setEnv({ EMBEDDING_MODEL: 'gemini-embedding-2' });
    const storeB = getVectorStoreFromEnv();

    expect(storeA).not.toBeNull();
    expect(storeB).not.toBeNull();
    expect(storeA).not.toBe(storeB);
  });
});

describe('Pipeline title propagation and embeddingModel stamping', () => {
  it('runIngest passes document.name as titles and stamps embedder.model on vectors', async () => {
    const database = await createTestDatabase();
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

    try {
      const storage = new MemoryStorageService();
      const user = await seedUser(database.db, { email: 'title-prop@example.com' });
      const doc = await seedDocument(database.db, user.id, {
        status: 'uploaded',
        name: 'Employee Handbook.txt',
      });
      await storage.upload(
        doc.storageKey,
        Buffer.from('Remote work stipend is $500 per year for equipment.'),
        'text/plain',
      );

      const capturedTitles: Array<string[] | undefined> = [];
      const capturedRecords: VectorRecordInput[] = [];

      const embedder = {
        dimension: 768,
        model: 'models/gemini-embedding-2',
        async embed() {
          return Array.from({ length: 768 }, () => 0.01);
        },
        async embedBatch(texts: string[], titles?: string[]) {
          capturedTitles.push(titles);
          return texts.map(() => Array.from({ length: 768 }, () => 0.01));
        },
      };

      const vectorStore: VectorStore = {
        mode: 'pinecone',
        async upsertDocumentChunks(_ns, _docId, records) {
          capturedRecords.push(...records);
        },
        async query() {
          return [];
        },
        async deleteDocument() {},
        async deleteNamespace() {},
      };

      const result = await runIngest(doc.id, {
        db: database.db,
        storage,
        embedder,
        vectorStore,
        generateSummary: false,
      });

      expect(result.status).toBe('ready');
      expect(capturedTitles[0]).toEqual(['Employee Handbook.txt']);
      expect(capturedRecords.length).toBe(1);
      expect(capturedRecords[0].embeddingModel).toBe('gemini-embedding-2');
    } finally {
      await database.close();
    }
  });

  it('legacy runIngestionPipeline passes document.name as titles and stamps embedder.model on vectors', async () => {
    const storage = new MemoryStorageService();
    await storage.upload(
      'docs/legacy.txt',
      Buffer.from('Quarterly revenue increased by 14 percent year over year.'),
      'text/plain',
    );

    const state = {
      doc: {
        id: 'doc-legacy-1',
        userId: 'user-1',
        name: 'Q4 Report.txt',
        mime: 'text/plain',
        storageKey: 'docs/legacy.txt',
        status: 'queued',
        pageCount: null,
        error: null,
        isDemo: false,
      },
      chunks: [] as any[],
    };

    const fakeDb = {
      select: vi.fn().mockImplementation(() => ({
        from: vi.fn().mockImplementation(() => ({
          where: vi.fn().mockImplementation(async () => {
            if (state.doc.status === 'embedding') return [];
            return [state.doc];
          }),
        })),
      })),
      update: vi.fn().mockImplementation(() => ({
        set: vi.fn().mockImplementation((fields: any) => ({
          where: vi.fn().mockImplementation(async () => {
            Object.assign(state.doc, fields);
          }),
        })),
      })),
      insert: vi.fn().mockImplementation(() => ({
        values: vi.fn().mockImplementation(async (items: any) => {
          state.chunks.push(...(Array.isArray(items) ? items : [items]));
        }),
      })),
      delete: vi.fn().mockImplementation(() => ({
        where: vi.fn().mockImplementation(async () => {}),
      })),
    };

    const capturedTitles: Array<string[] | undefined> = [];
    const capturedRecords: VectorRecordInput[] = [];

    const embedder = {
      dimension: 768,
      model: 'gemini-embedding-2',
      async embed() {
        return Array.from({ length: 768 }, () => 0.02);
      },
      async embedBatch(texts: string[], titles?: string[]) {
        capturedTitles.push(titles);
        return texts.map(() => Array.from({ length: 768 }, () => 0.02));
      },
    };

    const vectorStore: VectorStore = {
      mode: 'pinecone',
      async upsertDocumentChunks(_ns, _docId, records) {
        capturedRecords.push(...records);
      },
      async query() {
        return [];
      },
      async deleteDocument() {},
      async deleteNamespace() {},
    };

    const res = await runIngestionPipeline('doc-legacy-1', {
      db: fakeDb,
      storage,
      embedder,
      vectorStore,
      skipSummary: true,
    });

    expect(res.status).toBe('ready');
    expect(capturedTitles[0]).toEqual(['Q4 Report.txt']);
    expect(capturedRecords[0].embeddingModel).toBe('gemini-embedding-2');
  });
});
