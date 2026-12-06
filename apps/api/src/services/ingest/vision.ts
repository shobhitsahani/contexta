import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { generateText } from 'ai';
import * as mupdf from 'mupdf';
import { normalizeUsage, type TokenUsage } from '../../lib/tokens.js';
import { cleanText } from './clean.js';
import {
  IngestError,
  type ParsedPage,
  type VisionResult,
  type VisionTranscriber,
} from './types.js';

const MAX_PAGES_PER_VISION_CALL = 10;

const TRANSCRIBE_INSTRUCTION = `Transcribe every page faithfully in reading order as plain text.
Keep headings, lists and tables (tables as simple rows with a separator).
Do not summarize, translate, explain or add commentary.
Start each page with a line that says ===PAGE N=== using the real page number.`;

export interface GeminiVisionOptions {
  apiKey: string;
  model: string;
}

interface VisionCallResult {
  pages: ParsedPage[];
  usage: TokenUsage;
  missing: number[];
}

/**
 * Primary path for scanned PDFs. Gemini reads the PDF directly; we split it
 * into ranges of at most 10 pages so one bad page does not poison the whole
 * document and so retries stay cheap.
 */
export class GeminiVisionTranscriber implements VisionTranscriber {
  private readonly model: string;
  private readonly google: ReturnType<typeof createGoogleGenerativeAI>;

  constructor(options: GeminiVisionOptions) {
    this.model = options.model;
    this.google = createGoogleGenerativeAI({ apiKey: options.apiKey });
  }

  async transcribe(
    pdf: Buffer,
    pageNumbers: number[],
    signal?: AbortSignal,
  ): Promise<VisionResult> {
    const requested = [...new Set(pageNumbers)].sort((a, b) => a - b);
    if (requested.length === 0) {
      return {
        pages: [],
        usage: { inputTokens: 0, outputTokens: 0 },
        provider: 'gemini',
        model: this.model,
      };
    }

    const pages: ParsedPage[] = [];
    let inputTokens = 0;
    let outputTokens = 0;

    for (let i = 0; i < requested.length; i += MAX_PAGES_PER_VISION_CALL) {
      const range = requested.slice(i, i + MAX_PAGES_PER_VISION_CALL);
      const result = await this.transcribeRange(pdf, range, signal);
      pages.push(...result.pages);
      inputTokens += result.usage.inputTokens;
      outputTokens += result.usage.outputTokens;
    }

    return {
      pages: pages.sort((a, b) => a.pageNumber - b.pageNumber),
      usage: { inputTokens, outputTokens },
      provider: 'gemini',
      model: this.model,
    };
  }

  private async transcribeRange(
    pdf: Buffer,
    range: number[],
    signal?: AbortSignal,
  ): Promise<VisionResult> {
    const rangePdf = extractPdfPages(pdf, range);
    const first = range[0];
    const last = range[range.length - 1];
    const prompt = `${TRANSCRIBE_INSTRUCTION}

Pages in this file: ${first} to ${last}. Use those real page numbers.`;

    const firstPass = await this.call(rangePdf, prompt, range, signal);
    if (firstPass.missing.length === 0) {
      return {
        pages: firstPass.pages,
        usage: firstPass.usage,
        provider: 'gemini',
        model: this.model,
      };
    }

    // One retry for pages the model skipped.
    const retry = await this.call(rangePdf, prompt, firstPass.missing, signal);
    const combined = new Map<number, string>();
    for (const page of [...firstPass.pages, ...retry.pages]) {
      combined.set(page.pageNumber, page.text);
    }
    const stillMissing = range.filter((page) => !combined.has(page));
    if (stillMissing.length > 0) {
      throw new IngestError(
        'SCAN_UNREADABLE',
        `The vision model did not return page ${stillMissing.join(', ')}.`,
      );
    }
    return {
      pages: range.map((page) => ({
        pageNumber: page,
        text: combined.get(page) ?? '',
      })),
      usage: {
        inputTokens: firstPass.usage.inputTokens + retry.usage.inputTokens,
        outputTokens: firstPass.usage.outputTokens + retry.usage.outputTokens,
      },
      provider: 'gemini',
      model: this.model,
    };
  }

  private async call(
    rangePdf: Buffer,
    prompt: string,
    expectedPages: number[],
    signal?: AbortSignal,
  ): Promise<VisionCallResult> {
    const response = await generateText({
      model: this.google(this.model),
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            {
              type: 'file',
              data: rangePdf,
              mediaType: 'application/pdf',
            },
          ],
        },
      ],
      temperature: 0,
      maxOutputTokens: 8192,
      abortSignal: signal,
    });

    const parsed = parsePageMarkers(response.text);
    const found = new Map(parsed.map((page) => [page.pageNumber, page.text]));
    return {
      pages: expectedPages
        .filter((page) => found.has(page))
        .map((page) => ({ pageNumber: page, text: found.get(page) ?? '' })),
      usage: normalizeUsage(response.usage),
      missing: expectedPages.filter((page) => !found.has(page)),
    };
  }
}

/**
 * Splits a PDF down to the requested 1-based pages using MuPDF (WASM, no
 * native build step). Falls back to the original buffer if splitting fails;
 * the page-range instruction still keeps the output scoped.
 */
export function extractPdfPages(pdf: Buffer, pageNumbers: number[]): Buffer {
  try {
    const source = mupdf.Document.openDocument(pdf, 'application/pdf') as mupdf.PDFDocument;
    const target = new mupdf.PDFDocument();
    pageNumbers.forEach((pageNumber, index) => {
      target.graftPage(index, source, pageNumber - 1);
    });
    const saved = target.saveToBuffer({});
    (target as unknown as { destroy?: () => void }).destroy?.();
    (source as unknown as { destroy?: () => void }).destroy?.();
    return Buffer.from(saved as unknown as Uint8Array);
  } catch {
    return pdf;
  }
}

/** Parses `===PAGE N===` blocks and removes the markers from the text. */
export function parsePageMarkers(text: string): ParsedPage[] {
  const marker = /^[ \t]*===+\s*PAGE\s+(\d+)\s*===+[ \t]*$/gim;
  const matches = [...text.matchAll(marker)];
  if (matches.length === 0) return [];

  const pages: ParsedPage[] = [];
  for (let i = 0; i < matches.length; i += 1) {
    const match = matches[i];
    const pageNumber = Number(match[1]);
    const start = (match.index ?? 0) + match[0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index ?? text.length : text.length;
    const pageText = cleanText(text.slice(start, end));
    if (Number.isFinite(pageNumber) && pageText) {
      pages.push({ pageNumber, text: pageText });
    }
  }
  return pages;
}
