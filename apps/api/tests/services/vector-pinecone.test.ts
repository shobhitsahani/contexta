import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { resetEnv, setEnv } from '../../src/config/env.js';
import { chunks } from '../../src/db/schema.js';
import { runIngest } from '../../src/services/ingest/pipeline.js';
import { createDrizzleRetrievalDB } from '../../src/services/retrieval/drizzleRetrieval.js';
import {
  resolveS3Region,
  S3StorageService,
} from '../../src/services/storage.js';
import {
  getVectorStoreFromEnv,
  parseVectorId,
  resetVectorStoreCache,
  resolveVectorNamespace,
  type VectorStore,
} from '../../src/services/vector/index.js';
import {
  createPineconeVectorStore,
  PINECONE_UPSERT_BATCH_SIZE,
  type PineconeNamespaceClient,
} from '../../src/services/vector/pinecone.js';
import { FakeStorage } from '../helpers.js';
import { seedDocument, seedUser } from '../helpers/seed.js';
import { createTestDatabase, type TestDatabase } from '../helpers/testDb.js';

describe('Backblaze B2 region & S3 alias helpers', () => {
  const envBackup = { ...process.env };

  afterEach(() => {
    process.env = { ...envBackup };
  });

  it('auto-detects Backblaze B2 region from endpoint URL', () => {
    expect(resolveS3Region('https://s3.us-west-004.backblazeb2.com')).toBe('us-west-004');
    expect(resolveS3Region('https://s3.eu-central-003.backblazeb2.com', 'auto')).toBe(
      'eu-central-003',
    );
    expect(resolveS3Region('https://example.r2.cloudflarestorage.com', 'auto')).toBe('auto');
  });

  it('constructs S3StorageService using B2_* env vars and signs requests', () => {
    process.env.B2_ENDPOINT = 'https://s3.us-west-004.backblazeb2.com';
    process.env.B2_KEY_ID = '004keyid';
    process.env.B2_APPLICATION_KEY = 'secret-app-key';
    process.env.B2_BUCKET = 'contexta-private';

    const s3 = new S3StorageService({});
    const headers = s3.signHeaders(
      'PUT',
      'https://s3.us-west-004.backblazeb2.com/contexta-private/documents/1/test.pdf',
      { 'content-type': 'application/pdf' },
      Buffer.from('pdf-bytes'),
    );

    expect(headers.authorization).toContain('us-west-004/s3/aws4_request');
    expect(headers.host).toBe('s3.us-west-004.backblazeb2.com');
  });
});

describe('PineconeVectorStore unit behavior (mocked client)', () => {
  afterEach(() => {
    resetEnv();
    resetVectorStoreCache();
  });

  it('batches upserts by 100 and omits raw text from metadata', async () => {
    const upsertedBatches: Array<{ namespace: string; count: number; sampleMeta: unknown; sampleId: string }> = [];
    const mockNs = (namespace: string): PineconeNamespaceClient => ({
      async upsert(options) {
        upsertedBatches.push({
          namespace,
          count: options.records.length,
          sampleId: options.records[0].id,
          sampleMeta: options.records[0].metadata,
        });
      },
      async query() {
        return { matches: [] };
      },
      async listPaginated() {
        return { vectors: [] };
      },
      async deleteMany() {},
      async deleteAll() {},
    });

    const store = createPineconeVectorStore({
      apiKey: 'pc-test',
      indexName: 'contexta-idx',
      getNamespaceClient: mockNs,
    });

    const total = PINECONE_UPSERT_BATCH_SIZE + 5;
    const records = Array.from({ length: total }, (_, idx) => ({
      documentId: 'doc-1',
      chunkIndex: idx,
      page: Math.floor(idx / 2) + 1,
      values: [0.1, 0.2, 0.3],
    }));

    await store.upsertDocumentChunks('user-a', 'doc-1', records);

    expect(upsertedBatches).toHaveLength(2);
    expect(upsertedBatches[0].count).toBe(PINECONE_UPSERT_BATCH_SIZE);
    expect(upsertedBatches[1].count).toBe(5);
    expect(upsertedBatches[0].sampleId).toBe('doc-1#0');
    expect(upsertedBatches[0].sampleMeta).toEqual({
      documentId: 'doc-1',
      chunkIndex: 0,
      page: 1,
    });
  });

  it('queries multiple namespaces, handles 404 namespaces, and sorts descending', async () => {
    const store = createPineconeVectorStore({
      apiKey: 'pc-test',
      indexName: 'contexta-idx',
      getNamespaceClient: (namespace) => ({
        async upsert() {},
        async query() {
          if (namespace === 'empty-ns') {
            const err = Object.assign(new Error('Namespace not found'), { status: 404 });
            throw err;
          }
          if (namespace === 'demo') {
            return {
              matches: [{ id: 'doc-demo#2', score: 0.91 }],
            };
          }
          return {
            matches: [
              { id: 'doc-u#0', score: 0.72, metadata: { documentId: 'doc-u', chunkIndex: 0, page: 1 } },
              { id: 'doc-u#1', score: 0.95, metadata: { documentId: 'doc-u', chunkIndex: 1, page: 2 } },
            ],
          };
        },
        async listPaginated() {
          return { vectors: [] };
        },
        async deleteMany() {},
        async deleteAll() {},
      }),
    });

    const matches = await store.query(
      ['user-a', 'demo', 'empty-ns', 'user-a'],
      ['doc-u', 'doc-demo'],
      [0.1, 0.2],
      2,
    );

    expect(matches).toEqual([
      { documentId: 'doc-u', chunkIndex: 1, page: 2, score: 0.95 },
      { documentId: 'doc-demo', chunkIndex: 2, page: null, score: 0.91 },
    ]);
  });

  it('propagates non-404 errors from Pinecone query', async () => {
    const store = createPineconeVectorStore({
      apiKey: 'pc-test',
      indexName: 'contexta-idx',
      getNamespaceClient: () => ({
        async upsert() {},
        async query() {
          throw new Error('Unauthorized API key');
        },
        async listPaginated() {
          return { vectors: [] };
        },
        async deleteMany() {},
        async deleteAll() {},
      }),
    });

    await expect(store.query(['user-a'], ['doc-1'], [0.1], 3)).rejects.toThrow(
      'Unauthorized API key',
    );
  });

  it('paginates prefix IDs during deleteDocument and wipes namespace via deleteNamespace', async () => {
    const deletedIdBatches: string[][] = [];
    let deleteAllCalled = false;

    const store = createPineconeVectorStore({
      apiKey: 'pc-test',
      indexName: 'contexta-idx',
      getNamespaceClient: () => ({
        async upsert() {},
        async query() {
          return { matches: [] };
        },
        async listPaginated(opts) {
          if (!opts?.paginationToken) {
            return {
              vectors: [{ id: 'doc-9#0' }, { id: 'doc-9#1' }],
              pagination: { next: 'page-2' },
            };
          }
          return {
            vectors: [{ id: 'doc-9#2' }],
            pagination: {},
          };
        },
        async deleteMany(opts) {
          deletedIdBatches.push(opts.ids);
        },
        async deleteAll() {
          deleteAllCalled = true;
        },
      }),
    });

    await store.deleteDocument('user-1', 'doc-9');
    expect(deletedIdBatches).toEqual([['doc-9#0', 'doc-9#1'], ['doc-9#2']]);

    await store.deleteNamespace('user-1');
    expect(deleteAllCalled).toBe(true);
  });

  it('resolves namespaces, vector IDs, and validates env configuration', () => {
    expect(resolveVectorNamespace('user-1', false)).toBe('user-1');
    expect(resolveVectorNamespace('user-1', true)).toBe('demo');
    expect(resolveVectorNamespace(null, false)).toBe('demo');
    expect(parseVectorId('abc-123#4')).toEqual({ documentId: 'abc-123', chunkIndex: 4 });
    expect(parseVectorId('invalid')).toBeNull();

    setEnv({ VECTOR_STORE: 'pgvector' });
    expect(getVectorStoreFromEnv()).toBeNull();

    setEnv({ VECTOR_STORE: 'pinecone', PINECONE_API_KEY: undefined, PINECONE_INDEX: undefined });
    expect(() => getVectorStoreFromEnv()).toThrow('PINECONE_API_KEY and PINECONE_INDEX');
  });
});

describe('Option A integration: Postgres text + external VectorStore', () => {
  let database: TestDatabase;
  let storage: FakeStorage;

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
    storage = new FakeStorage();
  });

  afterAll(async () => {
    await database.close();
  });

  it('stores chunks in Postgres with embedding=NULL, hydrates search hits, and blocks cross-user reads', async () => {
    const owner = await seedUser(database.db, { email: 'owner-opt-a@example.com' });
    const intruder = await seedUser(database.db, { email: 'intruder-opt-a@example.com' });
    const doc = await seedDocument(database.db, owner.id, {
      status: 'uploaded',
      name: 'msa.txt',
    });

    await storage.upload(
      doc.storageKey,
      Buffer.from('Section 8.2 Term & Renewal: send written opt-out notice 45 days before renewal.'),
      'text/plain',
    );

    const storeData = new Map<string, Array<{ documentId: string; chunkIndex: number; page: number; values: number[] }>>();
    const mockVectorStore: VectorStore = {
      mode: 'pinecone',
      async upsertDocumentChunks(ns, _documentId, records) {
        storeData.set(ns, records);
      },
      async query(namespaces, docIds) {
        const out = [];
        for (const ns of namespaces) {
          for (const rec of storeData.get(ns) ?? []) {
            if (docIds.includes(rec.documentId)) {
              out.push({
                documentId: rec.documentId,
                chunkIndex: rec.chunkIndex,
                page: rec.page,
                score: 0.94,
              });
            }
          }
        }
        return out;
      },
      async deleteDocument(ns, documentId) {
        const list = storeData.get(ns) ?? [];
        storeData.set(
          ns,
          list.filter((r) => r.documentId !== documentId),
        );
      },
      async deleteNamespace(ns) {
        storeData.delete(ns);
      },
    };

    const fakeEmbedder = {
      dimension: 768,
      async embed() {
        return Array.from({ length: 768 }, () => 0.05);
      },
      async embedBatch(texts: string[]) {
        return texts.map(() => Array.from({ length: 768 }, () => 0.05));
      },
    };

    const ingestRes = await runIngest(doc.id, {
      db: database.db,
      storage,
      embedder: fakeEmbedder,
      vectorStore: mockVectorStore,
      generateSummary: false,
    });

    expect(ingestRes.status).toBe('ready');
    expect(storeData.get(owner.id)?.length).toBeGreaterThan(0);

    const dbChunkRows = await database.db
      .select()
      .from(chunks)
      .where(eq(chunks.documentId, doc.id));

    expect(dbChunkRows.length).toBeGreaterThan(0);
    expect(dbChunkRows[0].embedding).toBeNull();
    expect(dbChunkRows[0].content).toContain('45 days');

    const retrievalDB = createDrizzleRetrievalDB(database.db, {
      vectorStore: mockVectorStore,
    });

    const ownerHits = await retrievalDB.vectorSearch(
      owner.id,
      [doc.id],
      Array.from({ length: 768 }, () => 0.05),
      5,
    );
    expect(ownerHits).toHaveLength(1);
    expect(ownerHits[0].documentName).toBe('msa.txt');
    expect(ownerHits[0].content).toContain('Section 8.2');

    const intruderHits = await retrievalDB.vectorSearch(
      intruder.id,
      [doc.id],
      Array.from({ length: 768 }, () => 0.05),
      5,
    );
    expect(intruderHits).toEqual([]);
  });
});
