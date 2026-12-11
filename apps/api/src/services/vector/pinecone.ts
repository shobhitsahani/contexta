import { Pinecone } from '@pinecone-database/pinecone';
import {
  formatVectorId,
  parseVectorId,
  type VectorMatch,
  type VectorRecordInput,
  type VectorStore,
} from './index.js';

export const PINECONE_UPSERT_BATCH_SIZE = 100;

export type PineconeMetadata = {
  documentId: string;
  chunkIndex: number;
  page: number;
};

/**
 * Minimal subset of Pinecone v9 namespace operations needed by Contexta.
 */
export interface PineconeNamespaceClient {
  upsert(options: {
    records: Array<{
      id: string;
      values: number[];
      metadata: PineconeMetadata;
    }>;
  }): Promise<void>;
  query(options: {
    vector: number[];
    topK: number;
    includeMetadata?: boolean;
    filter?: Record<string, unknown>;
  }): Promise<{
    matches?: Array<{
      id: string;
      score?: number;
      metadata?: Record<string, unknown>;
    }>;
  }>;
  listPaginated(options?: {
    prefix?: string;
    limit?: number;
    paginationToken?: string;
  }): Promise<{
    vectors?: Array<{ id?: string }>;
    pagination?: { next?: string };
  }>;
  deleteMany(options: { ids: string[] }): Promise<void>;
  deleteAll(): Promise<void>;
}

export interface PineconeVectorStoreOptions {
  apiKey: string;
  indexName: string;
  getNamespaceClient?: (namespace: string) => PineconeNamespaceClient;
}

function isPineconeNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { status?: number; name?: string; message?: string };
  if (record.status === 404) return true;
  if (record.name === 'PineconeNotFoundError') return true;
  const msg = (record.message || '').toLowerCase();
  return msg.includes('namespace not found') || msg.includes('404');
}

function toVectorMatch(raw: {
  id: string;
  score?: number;
  metadata?: Record<string, unknown>;
}): VectorMatch | null {
  const parsed = parseVectorId(raw.id);
  const metaDocId =
    typeof raw.metadata?.documentId === 'string'
      ? raw.metadata.documentId
      : parsed?.documentId;
  const metaChunkIdx =
    typeof raw.metadata?.chunkIndex === 'number'
      ? raw.metadata.chunkIndex
      : parsed?.chunkIndex;
  const page = typeof raw.metadata?.page === 'number' ? raw.metadata.page : null;

  if (!metaDocId || typeof metaChunkIdx !== 'number' || !Number.isInteger(metaChunkIdx)) {
    return null;
  }

  return {
    documentId: metaDocId,
    chunkIndex: metaChunkIdx,
    page,
    score: typeof raw.score === 'number' ? raw.score : 0,
  };
}

/**
 * Pinecone Serverless VectorStore adapter (Option A: stores only vectors and
 * numeric/ID metadata; raw chunk text never leaves PostgreSQL).
 */
export function createPineconeVectorStore(
  options: PineconeVectorStoreOptions,
): VectorStore {
  let client: Pinecone | undefined;
  const getNamespace =
    options.getNamespaceClient ??
    ((namespace: string) => {
      if (!client) {
        client = new Pinecone({ apiKey: options.apiKey });
      }
      return client.index<PineconeMetadata>({
        name: options.indexName,
        namespace,
      }) as unknown as PineconeNamespaceClient;
    });

  return {
    mode: 'pinecone',

    async upsertDocumentChunks(
      namespace: string,
      documentId: string,
      chunks: VectorRecordInput[],
    ): Promise<void> {
      if (chunks.length === 0) return;
      const nsClient = getNamespace(namespace);

      for (let i = 0; i < chunks.length; i += PINECONE_UPSERT_BATCH_SIZE) {
        const batch = chunks.slice(i, i + PINECONE_UPSERT_BATCH_SIZE);
        await nsClient.upsert({
          records: batch.map((c) => ({
            id: formatVectorId(documentId, c.chunkIndex),
            values: c.values,
            metadata: {
              documentId,
              chunkIndex: c.chunkIndex,
              page: c.page,
            },
          })),
        });
      }
    },

    async query(
      namespaces: string[],
      documentIds: string[],
      queryVec: number[],
      topK: number,
    ): Promise<VectorMatch[]> {
      const uniqueNamespaces = [...new Set(namespaces.filter(Boolean))];
      if (
        uniqueNamespaces.length === 0 ||
        documentIds.length === 0 ||
        queryVec.length === 0 ||
        topK <= 0
      ) {
        return [];
      }

      const perNamespaceMatches = await Promise.all(
        uniqueNamespaces.map(async (ns) => {
          try {
            const response = await getNamespace(ns).query({
              vector: queryVec,
              topK,
              includeMetadata: true,
              filter: {
                documentId: { $in: documentIds },
              },
            });
            return (response.matches ?? [])
              .map(toVectorMatch)
              .filter((m): m is VectorMatch => m !== null);
          } catch (err) {
            if (isPineconeNotFoundError(err)) {
              return [];
            }
            throw err;
          }
        }),
      );

      return perNamespaceMatches
        .flat()
        .sort((a, b) => b.score - a.score)
        .slice(0, topK);
    },

    async deleteDocument(namespace: string, documentId: string): Promise<void> {
      const nsClient = getNamespace(namespace);
      const prefix = `${documentId}#`;
      let paginationToken: string | undefined;

      try {
        do {
          const page = await nsClient.listPaginated({
            prefix,
            limit: 100,
            paginationToken,
          });
          const ids = (page.vectors ?? [])
            .map((v) => v.id)
            .filter((id): id is string => typeof id === 'string' && id.length > 0);
          if (ids.length > 0) {
            await nsClient.deleteMany({ ids });
          }
          paginationToken = page.pagination?.next;
        } while (paginationToken);
      } catch (err) {
        if (isPineconeNotFoundError(err)) {
          return;
        }
        throw err;
      }
    },

    async deleteNamespace(namespace: string): Promise<void> {
      try {
        await getNamespace(namespace).deleteAll();
      } catch (err) {
        if (isPineconeNotFoundError(err)) {
          return;
        }
        throw err;
      }
    },
  };
}
