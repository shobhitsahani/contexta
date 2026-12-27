import { DEFAULT_MODELS } from "@contexta/shared";
import { getEnv } from "../../config/env.js";
import type { Embedder } from "../embedding/embedder.js";

export const FIXED_EMBEDDING_DIMENSION = 768;
export const MAX_EMBEDDING_BATCH_SIZE = 64;
export const DEFAULT_V2_CONCURRENCY = 4;

export interface GeminiEmbedderOptions {
  apiKey?: string;
  model?: string;
  dimension?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  taskType?: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY" | "SEMANTIC_SIMILARITY" | "CLASSIFICATION" | "CLUSTERING";
  batchDelayMs?: number;
  /** Bounded parallelism for per-chunk gemini-embedding-2 requests (default 4). */
  concurrency?: number;
}

/**
 * Normalizes an embedding model name by trimming, lowercasing, and stripping
 * any leading `models/` resource prefix.
 */
export function normalizeEmbeddingModel(model: string): string {
  return model.trim().toLowerCase().replace(/^models\//, "");
}

/**
 * Returns true for `gemini-embedding-2` (including `models/` prefix or versioned variants).
 */
export function isGeminiEmbedding2Model(model: string): boolean {
  const normalized = normalizeEmbeddingModel(model);
  return normalized === "gemini-embedding-2" || normalized.startsWith("gemini-embedding-2-");
}

/**
 * Formats text for `gemini-embedding-2` retrieval using inline task prefixes
 * instead of the legacy `taskType` field.
 */
export function formatEmbedding2Text(
  text: string,
  taskType?: string,
  title?: string,
): string {
  const cleanText = text.trim() || " ";
  if (taskType === "RETRIEVAL_QUERY") {
    return `task: question answering | query: ${cleanText}`;
  }
  if (taskType === "SEMANTIC_SIMILARITY") {
    return `task: sentence similarity | text: ${cleanText}`;
  }
  if (taskType === "CLASSIFICATION") {
    return `task: classification | text: ${cleanText}`;
  }
  if (taskType === "CLUSTERING") {
    return `task: clustering | text: ${cleanText}`;
  }
  const safeTitle = title?.trim() || "document";
  return `title: ${safeTitle} | text: ${cleanText}`;
}

function redactEmbeddingError(message: string): string {
  return message.replace(/([?&]key=)[^&\s"']+/gi, "$1[REDACTED]");
}

/**
 * Gemini Embedder implementing the shared Embedder interface (default 768 dims).
 *
 * Dual-mode:
 * - `gemini-embedding-001` (legacy): `:batchEmbedContents` with `taskType`.
 * - `gemini-embedding-2`: per-chunk `:embedContent` with inline task prefixes,
 *   `embedContentConfig.outputDimensionality`, and bounded concurrency (never
 *   aggregates multiple chunks into one embedding call).
 */
export class GeminiEmbedder implements Embedder {
  readonly dimension: number;
  readonly model: string;
  private apiKey: string;
  private maxRetries: number;
  private baseDelayMs: number;
  private taskType?: string;
  private batchDelayMs: number;
  private concurrency: number;

  constructor(options: GeminiEmbedderOptions = {}) {
    const env = getEnv();
    this.dimension = options.dimension ?? env.EMBEDDING_DIMENSIONS ?? FIXED_EMBEDDING_DIMENSION;
    this.apiKey = options.apiKey ?? env.EMBEDDING_API_KEY;
    this.model =
      options.model?.trim() || env.EMBEDDING_MODEL?.trim() || DEFAULT_MODELS.embedding;
    this.maxRetries = options.maxRetries ?? 3;
    this.baseDelayMs = options.baseDelayMs ?? 1000;
    this.taskType = options.taskType ?? "RETRIEVAL_DOCUMENT";
    this.batchDelayMs = options.batchDelayMs ?? 0;
    this.concurrency =
      typeof options.concurrency === "number" && Number.isFinite(options.concurrency)
        ? Math.max(1, Math.floor(options.concurrency))
        : DEFAULT_V2_CONCURRENCY;
  }

  async embed(text: string, title?: string): Promise<number[]> {
    const results = await this.embedBatch([text], title ? [title] : undefined);
    return results[0];
  }

  async embedBatch(texts: string[], titles?: string[]): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }

    if (isGeminiEmbedding2Model(this.model)) {
      return this.embedBatchV2(texts, titles);
    }

    // Legacy gemini-embedding-001 path: split into chunks of MAX_EMBEDDING_BATCH_SIZE
    const allEmbeddings: number[][] = [];
    for (let i = 0; i < texts.length; i += MAX_EMBEDDING_BATCH_SIZE) {
      if (i > 0 && this.batchDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, this.batchDelayMs));
      }
      const slice = texts.slice(i, i + MAX_EMBEDDING_BATCH_SIZE);
      const batchResult = await this.callWithRetry(() => this.executeBatchRequest(slice));
      allEmbeddings.push(...batchResult);
    }

    return allEmbeddings;
  }

  private async embedBatchV2(texts: string[], titles?: string[]): Promise<number[][]> {
    const results: number[][] = new Array(texts.length);
    let nextIndex = 0;
    const workerCount = Math.min(this.concurrency, texts.length);

    const workers = Array.from({ length: workerCount }, async () => {
      while (nextIndex < texts.length) {
        const index = nextIndex;
        nextIndex += 1;
        if (index > 0 && this.batchDelayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, this.batchDelayMs));
        }
        const formatted = formatEmbedding2Text(
          texts[index],
          this.taskType,
          titles?.[index],
        );
        results[index] = await this.callWithRetry(() => this.executeSingleV2Request(formatted));
      }
    });

    await Promise.all(workers);
    return results;
  }

  private async callWithRetry<T>(fn: () => Promise<T>): Promise<T> {
    let attempt = 0;
    let delay = this.baseDelayMs;

    while (true) {
      attempt++;
      try {
        return await fn();
      } catch (err: any) {
        const safeMessage = redactEmbeddingError(String(err?.message ?? err));
        const isRateLimit =
          err?.status === 429 ||
          safeMessage.includes("429") ||
          safeMessage.includes("RESOURCE_EXHAUSTED");
        const isTransient =
          err?.status >= 500 ||
          safeMessage.includes("503") ||
          safeMessage.includes("fetch failed");

        if ((isRateLimit || isTransient) && attempt <= this.maxRetries) {
          // Exponential backoff with jitter
          const jitter = Math.random() * 200;
          await new Promise((res) => setTimeout(res, delay + jitter));
          delay *= 2;
          continue;
        }

        const safeErr = new Error(
          `Gemini embedding failed after ${attempt} attempts: ${safeMessage}`,
        );
        throw safeErr;
      }
    }
  }

  private async executeSingleV2Request(formattedText: string): Promise<number[]> {
    const modelPath = this.model.startsWith("models/") ? this.model : `models/${this.model}`;
    const url = `https://generativelanguage.googleapis.com/v1beta/${modelPath}:embedContent?key=${encodeURIComponent(this.apiKey)}`;

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: modelPath,
        content: {
          parts: [{ text: formattedText }],
        },
        embedContentConfig: {
          outputDimensionality: this.dimension,
        },
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      const error: any = new Error(
        `Gemini embedding API error ${response.status}: ${redactEmbeddingError(errText)}`,
      );
      error.status = response.status;
      throw error;
    }

    const data: any = await response.json();
    const values: number[] = data?.embedding?.values;
    if (!Array.isArray(values) || values.length === 0) {
      throw new Error("Gemini embedding returned no vector values");
    }

    return this.fitDimension(values);
  }

  private async executeBatchRequest(texts: string[]): Promise<number[][]> {
    const modelPath = this.model.startsWith("models/") ? this.model : `models/${this.model}`;
    const url = `https://generativelanguage.googleapis.com/v1beta/${modelPath}:batchEmbedContents?key=${encodeURIComponent(this.apiKey)}`;

    const requests = texts.map((text) => ({
      model: modelPath,
      content: {
        parts: [{ text: text.trim() || " " }],
      },
      outputDimensionality: this.dimension,
      ...(this.taskType ? { taskType: this.taskType } : {}),
    }));

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requests }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      const error: any = new Error(
        `Gemini embedding API error ${response.status}: ${redactEmbeddingError(errText)}`,
      );
      error.status = response.status;
      throw error;
    }

    const data: any = await response.json();
    const embeddings: any[] = data?.embeddings || [];

    if (embeddings.length !== texts.length) {
      throw new Error(
        `Gemini embedding returned ${embeddings.length} vectors for ${texts.length} texts`,
      );
    }

    return embeddings.map((item) => this.fitDimension(item?.values || []));
  }

  private fitDimension(raw: number[]): number[] {
    const values = raw.slice(0, this.dimension);
    while (values.length < this.dimension) {
      values.push(0);
    }
    return values;
  }
}
