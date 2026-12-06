import type { TokenUsage } from '../../lib/tokens.js';

export type IngestMethod = 'text' | 'vision' | 'ocr';

export interface ParsedPage {
  pageNumber: number;
  text: string;
}

export interface ParsedDocument {
  pages: ParsedPage[];
  method: IngestMethod;
  warnings: string[];
}

/** Machine-readable ingestion failure. `code` is returned to the UI as-is. */
export class IngestError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'IngestError';
    this.code = code;
  }
}

export interface VisionResult {
  pages: ParsedPage[];
  usage: TokenUsage;
  provider: string;
  model: string;
}

export interface VisionTranscriber {
  /** Transcribes the given 1-based page numbers from a PDF buffer. */
  transcribe(
    pdf: Buffer,
    pageNumbers: number[],
    signal?: AbortSignal,
  ): Promise<VisionResult>;
}

export interface OcrResult {
  pages: ParsedPage[];
}

export interface OcrEngine {
  /** Rasterizes and OCRs the given 1-based page numbers from a PDF buffer. */
  transcribe(
    pdf: Buffer,
    pageNumbers: number[],
    signal?: AbortSignal,
  ): Promise<OcrResult>;
}

export interface IngestOptions {
  vision?: VisionTranscriber | null;
  ocr?: OcrEngine | null;
  /** Force OCR even when a vision transcriber is configured (tests/manual). */
  forceOcr?: boolean;
  signal?: AbortSignal;
}
