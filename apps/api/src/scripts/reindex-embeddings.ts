import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { and, asc, eq } from 'drizzle-orm';
import { getEnv } from '../config/env.js';
import { createDatabase, type Db } from '../db/client.js';
import { chunks as chunksTable, documentPages, documents } from '../db/schema.js';
import type { Embedder } from '../services/embedding/embedder.js';
import { chunkDocument } from '../services/ingestion/chunk.js';
import {
  GeminiEmbedder,
  MAX_EMBEDDING_BATCH_SIZE,
  normalizeEmbeddingModel,
} from '../services/ingestion/embed.js';
import {
  resolveVectorNamespace,
  type VectorStore,
} from '../services/vector/index.js';
import { createPineconeVectorStore } from '../services/vector/pinecone.js';

export interface ReindexOptions {
  dryRun: boolean;
  targetModel: string;
  documentId?: string;
  userId?: string;
  limit?: number;
  batchSize?: number;
  concurrency?: number;
}

export interface ReindexDocumentReport {
  documentId: string;
  name: string;
  pageCount: number;
  chunkCount: number;
  action: 'would_reindex' | 'reindexed' | 'skipped_no_pages' | 'failed';
  error?: string;
}

export interface ReindexReport {
  dryRun: boolean;
  targetModel: string;
  vectorStoreMode: 'pinecone' | 'pgvector';
  documentsScanned: number;
  documentsReindexed: number;
  documentsSkipped: number;
  documentsFailed: number;
  totalChunks: number;
  details: ReindexDocumentReport[];
}

export interface ReindexDependencies {
  db: Db;
  embedder?: Embedder;
  vectorStore?: VectorStore | null;
  vectorStoreMode?: 'pinecone' | 'pgvector';
}

function parsePositiveInt(flag: string, raw: string | undefined): number {
  if (!raw || !/^\d+$/.test(raw)) {
    throw new Error(`${flag} requires a positive integer value.`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${flag} must be a positive integer.`);
  }
  return value;
}

function requireValue(flag: string, raw: string | undefined): string {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) {
    throw new Error(`${flag} requires a value.`);
  }
  return trimmed;
}

function redactErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.replace(/([?&]key=)[^&\s"']+/gi, '$1[REDACTED]').slice(0, 500);
}

/**
 * Parses CLI flags for `reindex-embeddings`.
 * Defaults to live mode only when explicitly run without `--dry-run`; pass
 * `--dry-run` to preview affected documents and chunk counts with zero writes
 * and zero embedding API calls.
 */
export function parseReindexArgs(
  argv: string[],
  defaultModel: string,
): ReindexOptions {
  const options: ReindexOptions = {
    dryRun: false,
    targetModel: normalizeEmbeddingModel(defaultModel),
    batchSize: MAX_EMBEDDING_BATCH_SIZE,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--document-id') {
      options.documentId = requireValue(arg, argv[++i]);
    } else if (arg === '--user-id') {
      options.userId = requireValue(arg, argv[++i]);
    } else if (arg === '--model') {
      options.targetModel = normalizeEmbeddingModel(requireValue(arg, argv[++i]));
    } else if (arg === '--limit') {
      options.limit = parsePositiveInt(arg, argv[++i]);
    } else if (arg === '--batch-size') {
      const size = parsePositiveInt(arg, argv[++i]);
      options.batchSize = Math.min(size, MAX_EMBEDDING_BATCH_SIZE);
    } else if (arg === '--concurrency') {
      options.concurrency = parsePositiveInt(arg, argv[++i]);
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return options;
}

/**
 * Re-embeds stored `document_pages` for `ready` documents into the target
 * embedding model. In live mode, all chunks for a document are embedded BEFORE
 * deleting old vectors/chunks so an API failure never wipes existing index data.
 */
export async function reindexDocuments(
  deps: ReindexDependencies,
  options: ReindexOptions,
): Promise<ReindexReport> {
  const normalizedModel = normalizeEmbeddingModel(options.targetModel);
  if (!normalizedModel) {
    throw new Error('targetModel must be non-empty.');
  }
  const vectorStore = deps.vectorStore ?? null;
  const vectorStoreMode = deps.vectorStoreMode ?? (vectorStore ? 'pinecone' : 'pgvector');
  const batchSize = Math.min(
    Math.max(1, options.batchSize ?? MAX_EMBEDDING_BATCH_SIZE),
    MAX_EMBEDDING_BATCH_SIZE,
  );

  if (!options.dryRun && !deps.embedder) {
    throw new Error('An embedder is required when dryRun is false.');
  }

  const conditions = [eq(documents.status, 'ready')];
  if (options.documentId) {
    conditions.push(eq(documents.id, options.documentId));
  }
  if (options.userId) {
    conditions.push(eq(documents.userId, options.userId));
  }

  const baseQuery = deps.db
    .select({
      id: documents.id,
      userId: documents.userId,
      name: documents.name,
      isDemo: documents.isDemo,
    })
    .from(documents)
    .where(and(...conditions))
    .orderBy(asc(documents.createdAt));

  const docRows = options.limit
    ? await baseQuery.limit(options.limit)
    : await baseQuery;

  const report: ReindexReport = {
    dryRun: options.dryRun,
    targetModel: normalizedModel,
    vectorStoreMode,
    documentsScanned: docRows.length,
    documentsReindexed: 0,
    documentsSkipped: 0,
    documentsFailed: 0,
    totalChunks: 0,
    details: [],
  };

  for (const doc of docRows) {
    const pages = await deps.db
      .select({
        pageNumber: documentPages.pageNumber,
        text: documentPages.text,
      })
      .from(documentPages)
      .where(eq(documentPages.documentId, doc.id))
      .orderBy(asc(documentPages.pageNumber));

    if (pages.length === 0) {
      report.documentsSkipped += 1;
      report.details.push({
        documentId: doc.id,
        name: doc.name,
        pageCount: 0,
        chunkCount: 0,
        action: 'skipped_no_pages',
      });
      continue;
    }

    const docChunks = chunkDocument(pages);
    if (docChunks.length === 0) {
      report.documentsSkipped += 1;
      report.details.push({
        documentId: doc.id,
        name: doc.name,
        pageCount: pages.length,
        chunkCount: 0,
        action: 'skipped_no_pages',
      });
      continue;
    }

    if (options.dryRun) {
      report.totalChunks += docChunks.length;
      report.details.push({
        documentId: doc.id,
        name: doc.name,
        pageCount: pages.length,
        chunkCount: docChunks.length,
        action: 'would_reindex',
      });
      continue;
    }

    try {
      const embedder = deps.embedder!;
      const title = doc.name.trim();
      const embeddings: number[][] = [];

      // Embed every chunk first so transient API errors leave old index intact.
      for (let i = 0; i < docChunks.length; i += batchSize) {
        const batch = docChunks.slice(i, i + batchSize);
        const texts = batch.map((c) => c.content);
        const batchVectors = title
          ? await embedder.embedBatch(texts, batch.map(() => title))
          : await embedder.embedBatch(texts);
        if (batchVectors.length !== batch.length) {
          throw new Error(
            `Embedding count mismatch for document ${doc.id}: expected ${batch.length}, got ${batchVectors.length}`,
          );
        }
        embeddings.push(...batchVectors);
      }

      if (vectorStore) {
        const namespace = resolveVectorNamespace(doc.userId, doc.isDemo);
        const records = docChunks.map((chunk, idx) => ({
          documentId: doc.id,
          chunkIndex: chunk.chunkIndex,
          page: chunk.page,
          values: embeddings[idx],
          embeddingModel: normalizedModel,
        }));
        if (vectorStore.pruneDocumentChunks) {
          // Overwrite chunk IDs in place first, then delete only stale trailing IDs,
          // so an upsert failure never leaves the document with zero vectors.
          await vectorStore.upsertDocumentChunks(namespace, doc.id, records);
          await vectorStore.pruneDocumentChunks(namespace, doc.id, docChunks.length);
        } else {
          await vectorStore.deleteDocument(namespace, doc.id);
          await vectorStore.upsertDocumentChunks(namespace, doc.id, records);
        }
      }

      await deps.db.transaction(async (tx) => {
        await tx.delete(chunksTable).where(eq(chunksTable.documentId, doc.id));
        await tx.insert(chunksTable).values(
          docChunks.map((chunk, idx) => ({
            documentId: doc.id,
            userId: doc.userId,
            chunkIndex: chunk.chunkIndex,
            page: chunk.page,
            content: chunk.content,
            tokenCount: chunk.tokenCount,
            embedding: vectorStore ? null : embeddings[idx],
          })),
        );
      });

      report.documentsReindexed += 1;
      report.totalChunks += docChunks.length;
      report.details.push({
        documentId: doc.id,
        name: doc.name,
        pageCount: pages.length,
        chunkCount: docChunks.length,
        action: 'reindexed',
      });
    } catch (error) {
      report.documentsFailed += 1;
      report.details.push({
        documentId: doc.id,
        name: doc.name,
        pageCount: pages.length,
        chunkCount: docChunks.length,
        action: 'failed',
        error: redactErrorMessage(error),
      });
    }
  }

  return report;
}

async function main(): Promise<void> {
  const env = getEnv();
  const options = parseReindexArgs(process.argv.slice(2), env.EMBEDDING_MODEL);

  if (!options.dryRun) {
    const apiKey = env.EMBEDDING_API_KEY?.trim() ?? '';
    if (!apiKey || apiKey === 'test-key') {
      throw new Error(
        'EMBEDDING_API_KEY must be set to a real key for live re-indexing. Use --dry-run to preview safely.',
      );
    }
  }

  const { db, pool } = createDatabase(env.DATABASE_URL);
  let vectorStore: VectorStore | null = null;
  if (!options.dryRun && env.VECTOR_STORE === 'pinecone') {
    const pineconeApiKey = env.PINECONE_API_KEY?.trim() ?? '';
    const pineconeIndex = env.PINECONE_INDEX?.trim() ?? '';
    if (!pineconeApiKey || !pineconeIndex) {
      await pool.end();
      throw new Error(
        'PINECONE_API_KEY and PINECONE_INDEX are required when VECTOR_STORE=pinecone',
      );
    }
    vectorStore = createPineconeVectorStore({
      apiKey: pineconeApiKey,
      indexName: pineconeIndex,
      embeddingModel: options.targetModel,
    });
  }
  const embedder = options.dryRun
    ? undefined
    : new GeminiEmbedder({
        apiKey: env.EMBEDDING_API_KEY,
        model: options.targetModel,
        dimension: env.EMBEDDING_DIMENSIONS,
        taskType: 'RETRIEVAL_DOCUMENT',
        ...(options.concurrency ? { concurrency: options.concurrency } : {}),
      });

  try {
    const report = await reindexDocuments(
      { db, embedder, vectorStore, vectorStoreMode: env.VECTOR_STORE },
      options,
    );
    console.log(
      `[reindex-embeddings] dryRun=${report.dryRun} model=${report.targetModel} store=${report.vectorStoreMode} scanned=${report.documentsScanned} reindexed=${report.documentsReindexed} skipped=${report.documentsSkipped} failed=${report.documentsFailed} chunks=${report.totalChunks}`,
    );
    for (const item of report.details) {
      const suffix = item.error ? ` error="${item.error}"` : '';
      console.log(
        `  ${item.action}  ${item.documentId}  pages=${item.pageCount}  chunks=${item.chunkCount}${suffix}`,
      );
    }
    if (report.documentsFailed > 0) {
      process.exitCode = 1;
    }
  } finally {
    await pool.end();
  }
}

const isDirectRun =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  (async () => {
    await import('dotenv/config');
    await main();
  })().catch((error: unknown) => {
    console.error('Re-index embeddings failed:', redactErrorMessage(error));
    process.exitCode = 1;
  });
}
