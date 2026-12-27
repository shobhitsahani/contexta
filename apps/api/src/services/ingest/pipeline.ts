import { LIMITS } from '@contexta/shared';
import { and, eq, ne, sql } from 'drizzle-orm';
import { db as defaultDb } from '../../db/client.js';
import type { Db } from '../../db/client.js';
import {
  chatDocuments,
  chunks as chunksTable,
  documentPages,
  documents,
  globalUsageDaily,
  llmKeys,
  usageEvents,
} from '../../db/schema.js';
import { estimateTokens } from '../../lib/tokens.js';
import type { Embedder } from '../embedding/embedder.js';
import {
  chunkDocument,
  type Chunk,
} from '../ingestion/chunk.js';
import { MAX_EMBEDDING_BATCH_SIZE, normalizeEmbeddingModel } from '../ingestion/embed.js';
import {
  generateAndStoreSummary,
  resolveSummaryCredentials,
} from '../ingestion/summary.js';
import type { LLMProvider } from '../llm/index.js';
import { getStorageService, type StorageService } from '../storage.js';
import {
  getVectorStoreFromEnv,
  resolveVectorNamespace,
  type VectorStore,
} from '../vector/index.js';
import { parseDocx } from './docx.js';
import { parsePdfText, mergeTextPages } from './pdf.js';
import { parseTxt } from './text.js';
import {
  IngestError,
  type IngestMethod,
  type IngestOptions,
  type OcrEngine,
  type ParsedDocument,
  type ParsedPage,
  type VisionTranscriber,
} from './types.js';

export interface IngestDependencies extends IngestOptions {
  db?: Db;
  storage?: StorageService;
  /**
   * Optional embedding step. When provided, page text is also chunked and
   * embedded into `chunks` so the existing retrieval pipeline can search it.
   * Pass `null` in tests that only exercise parsing and page storage.
   */
  embedder?: Embedder | null;
  vectorStore?: VectorStore | null;
  masterKey?: Buffer;
  llm?: LLMProvider;
  generateSummary?: boolean;
}

export interface IngestResult {
  documentId: string;
  status: 'ready' | 'failed';
  pageCount: number;
  tokenEstimate: number;
  method: IngestMethod | null;
  errorCode: string | null;
}

interface DocumentRowLike {
  id: string;
  userId: string | null;
  name?: string;
  isDemo?: boolean | null;
  mime: string;
  storageKey: string;
  status: string;
  pageCount: number | null;
  tokenEstimate: number | null;
}

/**
 * Parses an uploaded file once and stores every page in `document_pages`.
 * The status change to ready and the page rows commit in one transaction, so
 * a crash can never leave a half-ingested document marked ready.
 */
export async function runIngest(
  documentId: string,
  deps: IngestDependencies = {},
): Promise<IngestResult> {
  const db = deps.db ?? defaultDb;
  const storage = deps.storage ?? getStorageService();

  const rows = await db
    .select()
    .from(documents)
    .where(eq(documents.id, documentId))
    .limit(1);
  const document = rows[0] as DocumentRowLike | undefined;
  if (!document) {
    throw new IngestError('NOT_FOUND', 'Document not found.');
  }

  if (document.status === 'ready' && document.pageCount && document.tokenEstimate) {
    return {
      documentId,
      status: 'ready',
      pageCount: document.pageCount,
      tokenEstimate: document.tokenEstimate,
      method: null,
      errorCode: null,
    };
  }

  await db
    .update(documents)
    .set({ status: 'processing', error: null, errorCode: null, updatedAt: new Date() })
    .where(eq(documents.id, documentId));

  try {
    const buffer = await storage.download(document.storageKey);
    const parsed = await parseByMime(buffer, document.mime, deps);

    if (parsed.pages.length > LIMITS.MAX_PAGES_PER_DOC) {
      throw new IngestError(
        'DOC_TOO_MANY_PAGES',
        `This document has more than ${LIMITS.MAX_PAGES_PER_DOC} pages.`,
      );
    }

    const pages = normalizePages(parsed.pages);
    if (pages.length === 0 || pages.every((page) => page.text.trim().length === 0)) {
      throw new IngestError('SCAN_UNREADABLE', 'We could not find readable text in this file.');
    }

    const tokenEstimate = pages.reduce(
      (total, page) => total + estimateTokens(page.text),
      0,
    );

    const limit = await contextLimitFor(db, document);
    const used = await usedTokensInChats(db, document.id);
    if (used + tokenEstimate > limit) {
      throw new IngestError(
        'CHAT_CONTEXT_FULL',
        'This chat has too much text. Remove a document or start a new chat.',
      );
    }

    // The retrieval pipeline still searches `chunks`; keep it fed from the
    // same parsed pages. Embedding and external vector upserts happen before
    // the transaction so a slow provider never holds a database lock open.
    const vectorStore =
      deps.vectorStore !== undefined ? deps.vectorStore : getVectorStoreFromEnv();
    const chunks = deps.embedder ? chunkDocument(pages) : [];
    const embeddingModel = deps.embedder?.model?.trim()
      ? normalizeEmbeddingModel(deps.embedder.model)
      : undefined;
    const embeddings = deps.embedder
      ? await embedChunks(deps.embedder, chunks, document.name)
      : [];

    if (vectorStore && deps.embedder) {
      const namespace = resolveVectorNamespace(document.userId, document.isDemo);
      await vectorStore.deleteDocument(namespace, documentId);
      if (chunks.length > 0) {
        await vectorStore.upsertDocumentChunks(
          namespace,
          documentId,
          chunks.map((chunk, index) => ({
            documentId,
            chunkIndex: chunk.chunkIndex,
            page: chunk.page,
            values: embeddings[index],
            ...(embeddingModel ? { embeddingModel } : {}),
          })),
        );
      }
    }

    await db.transaction(async (tx) => {
      await tx.delete(documentPages).where(eq(documentPages.documentId, documentId));
      await tx.insert(documentPages).values(
        pages.map((page) => ({
          documentId,
          pageNumber: page.pageNumber,
          text: page.text,
          tokenEstimate: estimateTokens(page.text),
        })),
      );

      if (deps.embedder) {
        await tx.delete(chunksTable).where(eq(chunksTable.documentId, documentId));
        if (chunks.length > 0) {
          await tx.insert(chunksTable).values(
            chunks.map((chunk, index) => ({
              documentId,
              userId: document.userId,
              chunkIndex: chunk.chunkIndex,
              page: chunk.page,
              content: chunk.content,
              tokenCount: chunk.tokenCount,
              embedding: vectorStore ? null : embeddings[index],
            })),
          );
        }
      }

      await tx
        .update(documents)
        .set({
          status: 'ready',
          error: null,
          errorCode: null,
          pageCount: pages.length,
          tokenEstimate,
          extractionMethod: parsed.method,
          updatedAt: new Date(),
        })
        .where(eq(documents.id, documentId));
    });

    if (deps.generateSummary !== false) {
      const creds = deps.llm
        ? undefined
        : await resolveSummaryCredentials({
            db,
            masterKey: deps.masterKey,
            userId: document.userId,
          });
      if (deps.llm || creds) {
        const totalText = pages
          .map((page) => `[Page ${page.pageNumber}]\n${page.text}`)
          .join('\n\n');
        await generateAndStoreSummary(
          documentId,
          { pages, pageCount: pages.length, totalText },
          db,
          deps.llm,
          creds ?? undefined,
        ).catch(() => undefined);
      }
    }

    return {
      documentId,
      status: 'ready',
      pageCount: pages.length,
      tokenEstimate,
      method: parsed.method,
      errorCode: null,
    };
  } catch (error) {
    const code = error instanceof IngestError ? error.code : 'INGESTION_FAILED';
    const message =
      error instanceof IngestError
        ? error.message
        : 'We could not read this document.';
    await db
      .update(documents)
      .set({
        status: 'failed',
        error: message,
        errorCode: code,
        updatedAt: new Date(),
      })
      .where(eq(documents.id, documentId));
    throw error instanceof IngestError ? error : new IngestError(code, message);
  }
}

async function parseByMime(
  buffer: Buffer,
  mime: string,
  deps: IngestDependencies,
): Promise<ParsedDocument> {
  if (mime === 'application/pdf') {
    return parsePdf(buffer, deps);
  }
  if (
    mime ===
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return parseDocx(buffer);
  }
  if (mime === 'text/plain') {
    return parseTxt(buffer);
  }
  throw new IngestError('UNSUPPORTED_FILE_TYPE', 'This file type is not supported.');
}

async function parsePdf(
  buffer: Buffer,
  deps: IngestDependencies,
): Promise<ParsedDocument> {
  const text = await parsePdfText(buffer);
  const pageNumbers = Array.from(
    { length: Math.max(text.pageCount, text.pages.length) },
    (_, index) => index + 1,
  );

  if (!text.scanned) {
    const warnings: string[] = [];
    if (text.emptyPages > 0) {
      warnings.push(
        `${text.emptyPages} page(s) had no text (possibly a diagram).`,
      );
    }
    return {
      pages: mergeTextPages(text.pages, pageNumbers.length),
      method: 'text',
      warnings,
    };
  }

  return transcribeScan(buffer, pageNumbers, deps);
}

async function transcribeScan(
  buffer: Buffer,
  pageNumbers: number[],
  deps: IngestDependencies,
): Promise<ParsedDocument> {
  const warnings: string[] = [];
  let visionError: unknown = null;

  if (deps.vision && !deps.forceOcr) {
    try {
      const result = await deps.vision.transcribe(buffer, pageNumbers, deps.signal);
      await recordVisionUsage(deps, result.provider, result.model, result.usage);
      return {
        pages: result.pages,
        method: 'vision',
        warnings,
      };
    } catch (error) {
      visionError = error;
      warnings.push('Vision extraction failed; trying OCR.');
    }
  }

  if (deps.ocr) {
    try {
      const result = await deps.ocr.transcribe(buffer, pageNumbers, deps.signal);
      return {
        pages: result.pages,
        method: 'ocr',
        warnings,
      };
    } catch {
      throw new IngestError(
        'SCAN_UNREADABLE',
        'We could not read the text in this scan. Try a clearer scan.',
      );
    }
  }

  if (visionError instanceof IngestError) throw visionError;
  throw new IngestError(
    'SCAN_UNREADABLE',
    'We could not read the text in this scan. Try a clearer scan.',
  );
}

async function recordVisionUsage(
  deps: IngestDependencies,
  provider: string,
  model: string,
  usage: { inputTokens: number; outputTokens: number },
): Promise<void> {
  const db = deps.db ?? defaultDb;
  // Usage is best-effort: it must never fail an otherwise good ingestion.
  const day = new Date().toISOString().slice(0, 10);
  const tokens = usage.inputTokens + usage.outputTokens;
  await db
    .insert(usageEvents)
    .values({
      kind: 'ingest_vision',
      provider,
      model,
      tokensIn: usage.inputTokens,
      tokensOut: usage.outputTokens,
      keySource: 'server',
    })
    .catch(() => undefined);
  await db
    .insert(globalUsageDaily)
    .values({ day, questions: 0, tokens, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: globalUsageDaily.day,
      set: {
        tokens: sql`${globalUsageDaily.tokens} + ${tokens}`,
        updatedAt: new Date(),
      },
    })
    .catch(() => undefined);
}

/**
 * Embeds chunks in provider-sized batches. Keeping this separate from the
 * transaction means a rate-limit retry does not roll back stored pages.
 */
async function embedChunks(
  embedder: Embedder,
  chunks: Chunk[],
  documentTitle?: string,
): Promise<number[][]> {
  if (chunks.length === 0) return [];

  const title = documentTitle?.trim();
  const vectors: number[][] = [];
  for (let i = 0; i < chunks.length; i += MAX_EMBEDDING_BATCH_SIZE) {
    const batch = chunks.slice(i, i + MAX_EMBEDDING_BATCH_SIZE);
    const result = title
      ? await embedder.embedBatch(
          batch.map((chunk) => chunk.content),
          batch.map(() => title),
        )
      : await embedder.embedBatch(batch.map((chunk) => chunk.content));
    if (result.length !== batch.length) {
      throw new IngestError(
        'EMBEDDING_FAILED',
        'The embedding provider returned an unexpected result.',
      );
    }
    vectors.push(...result);
  }
  return vectors;
}

function normalizePages(pages: ParsedPage[]): ParsedPage[] {
  // Keep one row per real page. Empty pages stay in place so page numbers in
  // answers match the original document.
  const byNumber = new Map<number, string>();
  for (const page of pages) {
    byNumber.set(page.pageNumber, page.text.trim());
  }
  return [...byNumber.entries()]
    .sort(([a], [b]) => a - b)
    .map(([pageNumber, text]) => ({ pageNumber, text }));
}

async function contextLimitFor(
  db: Db,
  document: DocumentRowLike,
): Promise<number> {
  if (!document.userId) return LIMITS.MAX_CONTEXT_TOKENS_FREE;
  const key = await db
    .select({ id: llmKeys.id })
    .from(llmKeys)
    .where(and(eq(llmKeys.userId, document.userId), eq(llmKeys.isActive, true)))
    .limit(1);
  return key.length > 0
    ? LIMITS.MAX_CONTEXT_TOKENS_BYOK
    : LIMITS.MAX_CONTEXT_TOKENS_FREE;
}

async function usedTokensInChats(db: Db, documentId: string): Promise<number> {
  const links = await db
    .select({ chatId: chatDocuments.chatId })
    .from(chatDocuments)
    .where(eq(chatDocuments.documentId, documentId));
  if (links.length === 0) return 0;

  let total = 0;
  for (const link of links) {
    const [row] = await db
      .select({ total: sql<number>`coalesce(sum(${documents.tokenEstimate}), 0)::int` })
      .from(chatDocuments)
      .innerJoin(documents, eq(chatDocuments.documentId, documents.id))
      .where(
        and(
          eq(chatDocuments.chatId, link.chatId),
          eq(documents.status, 'ready'),
          ne(documents.id, documentId),
        ),
      );
    total = Math.max(total, row?.total ?? 0);
  }
  return total;
}

/**
 * On boot: documents left in processing are retried, and documents waiting
 * for a job get one. This is what makes a free host that sleeps mid-job safe.
 */
export async function recoverStuckIngestions(db: Db = defaultDb): Promise<number> {
  const reset: unknown = await db.execute(sql`
    UPDATE documents
    SET status = 'uploaded', error = NULL, error_code = NULL, updated_at = NOW()
    WHERE status IN ('processing', 'parsing', 'embedding', 'queued')
  `);
  await db.execute(sql`
    INSERT INTO jobs (document_id, status, attempts, run_at)
    SELECT d.id, 'queued', 0, NOW()
    FROM documents d
    WHERE d.status = 'uploaded'
      AND NOT EXISTS (
        SELECT 1 FROM jobs j
        WHERE j.document_id = d.id AND j.status IN ('queued', 'processing')
      )
  `);
  const row = reset as { rowCount?: number } | undefined;
  return row?.rowCount ?? 0;
}

export type { VisionTranscriber, OcrEngine };
