import { getEnv } from '../../config/env.js';
import type { Db } from '../../db/client.js';
import type { Logger } from '../../lib/logger.js';
import { JobWorker, PgQueue } from '../../queue/pgQueue.js';
import type { Embedder } from '../embedding/embedder.js';
import { GeminiEmbedder } from '../ingestion/embed.js';
import { getVectorStoreFromEnv, type VectorStore } from '../vector/index.js';
import { TesseractOcrEngine } from './ocr.js';
import { recoverStuckIngestions, runIngest } from './pipeline.js';
import type { OcrEngine, VisionTranscriber } from './types.js';
import { GeminiVisionTranscriber } from './vision.js';

export interface IngestionWorkerOptions {
  db: Db;
  logger: Logger;
  concurrency?: number;
  vision?: VisionTranscriber | null;
  ocr?: OcrEngine | null;
  /** Pass `null` to store pages without building the search index (tests). */
  embedder?: Embedder | null;
  vectorStore?: VectorStore | null;
  masterKey?: Buffer;
}

export interface IngestionWorkerHandle {
  stop(): void;
}

/**
 * Starts the in-process ingestion workers. Two jobs run at once: enough to
 * feel responsive, small enough for a 512 MB free host.
 */
export async function startIngestionWorkers(
  options: IngestionWorkerOptions,
): Promise<IngestionWorkerHandle> {
  const env = getEnv();
  await recoverStuckIngestions(options.db);

  const vision =
    options.vision !== undefined
      ? options.vision
      : env.SERVER_GEMINI_API_KEY
        ? new GeminiVisionTranscriber({
            apiKey: env.SERVER_GEMINI_API_KEY,
            model: env.SERVER_GEMINI_MODEL,
          })
        : null;

  const ocr =
    options.ocr !== undefined
      ? options.ocr
      : env.OCR_ENGINE === 'tesseract'
        ? new TesseractOcrEngine({ lang: env.OCR_LANG })
        : null;

  // Full-context chat needs pages, not vectors. Embedding is only started when
  // a real embedding key exists, so a pages-only deployment still ingests.
  const embedder =
    options.embedder !== undefined
      ? options.embedder
      : env.EMBEDDING_API_KEY && env.EMBEDDING_API_KEY !== 'test-key'
        ? new GeminiEmbedder()
        : null;

  const vectorStore =
    options.vectorStore !== undefined ? options.vectorStore : getVectorStoreFromEnv();

  const queue = new PgQueue(options.db);
  const handler = async (job: { documentId: string }) => {
    await runIngest(job.documentId, {
      db: options.db,
      vision,
      ocr,
      embedder,
      vectorStore,
      masterKey: options.masterKey,
      forceOcr: env.OCR_ENGINE === 'off' ? false : undefined,
    });
  };

  const workers = Array.from(
    { length: Math.max(1, options.concurrency ?? 2) },
    () => new JobWorker(queue, handler),
  );
  for (const worker of workers) worker.start();
  options.logger.info('ingestion_workers_started', { count: workers.length });

  return {
    stop() {
      for (const worker of workers) worker.stop();
    },
  };
}
