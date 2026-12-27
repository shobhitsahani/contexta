import { getEnv } from '../../config/env.js';
import {
  isGeminiEmbedding2Model,
  normalizeEmbeddingModel,
} from '../ingestion/embed.js';
import { createPineconeVectorStore } from './pinecone.js';

export const DEMO_VECTOR_NAMESPACE = 'demo';

export interface VectorRecordInput {
  documentId: string;
  chunkIndex: number;
  page: number;
  values: number[];
  embeddingModel?: string;
}

export interface VectorMatch {
  documentId: string;
  chunkIndex: number;
  page: number | null;
  score: number;
  embeddingModel?: string;
}

export interface EmbeddingModelMismatchInfo {
  hasMismatch: boolean;
  expectedModel: string;
  mismatchedModels: string[];
  untaggedCount: number;
}

/**
 * Detects mixed embedding vector spaces (e.g. `gemini-embedding-001` vs
 * `gemini-embedding-2`, or legacy untagged vectors queried with v2).
 */
export function detectEmbeddingModelMismatch(
  expectedModel: string,
  observedModels: Array<string | undefined | null>,
): EmbeddingModelMismatchInfo {
  const expected = normalizeEmbeddingModel(expectedModel);
  const mismatchedSet = new Set<string>();
  let untaggedCount = 0;

  for (const raw of observedModels) {
    if (!raw || !raw.trim()) {
      untaggedCount += 1;
      continue;
    }
    const normalized = normalizeEmbeddingModel(raw);
    if (normalized !== expected) {
      mismatchedSet.add(normalized);
    }
  }

  const mismatchedModels = [...mismatchedSet].sort();
  return {
    hasMismatch:
      mismatchedModels.length > 0 ||
      (untaggedCount > 0 && isGeminiEmbedding2Model(expected)),
    expectedModel: expected,
    mismatchedModels,
    untaggedCount,
  };
}

/**
 * External vector index abstraction (Option A: Pinecone Serverless vectors
 * paired with PostgreSQL chunk text + full-text keyword search).
 */
export interface VectorStore {
  readonly mode: 'pinecone';
  upsertDocumentChunks(
    namespace: string,
    documentId: string,
    chunks: VectorRecordInput[],
  ): Promise<void>;
  query(
    namespaces: string[],
    documentIds: string[],
    queryVec: number[],
    topK: number,
  ): Promise<VectorMatch[]>;
  deleteDocument(namespace: string, documentId: string): Promise<void>;
  /**
   * Optional safe cleanup used during re-indexing: removes only chunk vectors
   * with `chunkIndex >= keepChunkCount` after new chunks have been upserted.
   */
  pruneDocumentChunks?(
    namespace: string,
    documentId: string,
    keepChunkCount: number,
  ): Promise<void>;
  deleteNamespace(namespace: string): Promise<void>;
}

/**
 * Maps document ownership to its Pinecone isolation namespace.
 */
export function resolveVectorNamespace(
  userId: string | null | undefined,
  isDemo?: boolean | null,
): string {
  if (isDemo || !userId) {
    return DEMO_VECTOR_NAMESPACE;
  }
  return userId;
}

export function formatVectorId(documentId: string, chunkIndex: number): string {
  return `${documentId}#${chunkIndex}`;
}

export function parseVectorId(
  id: string,
): { documentId: string; chunkIndex: number } | null {
  const sep = id.lastIndexOf('#');
  if (sep <= 0 || sep >= id.length - 1) {
    return null;
  }
  const documentId = id.slice(0, sep);
  const chunkIndex = Number(id.slice(sep + 1));
  if (!Number.isInteger(chunkIndex) || chunkIndex < 0) {
    return null;
  }
  return { documentId, chunkIndex };
}

let cachedKey: string | undefined;
let cachedStore: VectorStore | null | undefined;
let testOverride: VectorStore | null | undefined;

/**
 * Returns the active external vector store configured by env (`null` for pgvector).
 */
export function getVectorStoreFromEnv(): VectorStore | null {
  if (testOverride !== undefined) {
    return testOverride;
  }

  const env = getEnv();
  if (env.VECTOR_STORE !== 'pinecone') {
    return null;
  }

  const apiKey = env.PINECONE_API_KEY?.trim() ?? '';
  const indexName = env.PINECONE_INDEX?.trim() ?? '';
  if (!apiKey || !indexName) {
    throw new Error(
      'PINECONE_API_KEY and PINECONE_INDEX are required when VECTOR_STORE=pinecone',
    );
  }

  const embeddingModel = normalizeEmbeddingModel(env.EMBEDDING_MODEL);
  const cacheSignature = `${indexName}:${apiKey.slice(-6)}:${embeddingModel}`;
  if (cachedStore !== undefined && cachedKey === cacheSignature) {
    return cachedStore;
  }

  cachedStore = createPineconeVectorStore({
    apiKey,
    indexName,
    embeddingModel,
  });
  cachedKey = cacheSignature;
  return cachedStore;
}

export function setVectorStoreForTest(store: VectorStore | null | undefined): void {
  testOverride = store;
}

export function resetVectorStoreCache(): void {
  testOverride = undefined;
  cachedKey = undefined;
  cachedStore = undefined;
}
