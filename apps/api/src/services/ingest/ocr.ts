import * as mupdf from 'mupdf';
import { cleanText } from './clean.js';
import {
  IngestError,
  type OcrEngine,
  type OcrResult,
  type ParsedPage,
} from './types.js';

interface TesseractWorker {
  recognize(image: Uint8Array): Promise<{ data: { text: string } }>;
  terminate(): Promise<unknown>;
}

interface TesseractModule {
  createWorker(lang: string): Promise<TesseractWorker>;
}

export interface TesseractOcrOptions {
  lang?: string;
  dpi?: number;
}

/**
 * Fallback for scans when vision is unavailable. MuPDF rasterizes pages in
 * WASM (no native canvas), then Tesseract reads each image.
 */
export class TesseractOcrEngine implements OcrEngine {
  private readonly lang: string;
  private readonly dpi: number;
  private workerPromise: Promise<TesseractWorker> | null = null;

  constructor(options: TesseractOcrOptions = {}) {
    this.lang = options.lang ?? 'eng';
    this.dpi = options.dpi ?? 200;
  }

  async transcribe(
    pdf: Buffer,
    pageNumbers: number[],
    signal?: AbortSignal,
  ): Promise<OcrResult> {
    const source = mupdf.Document.openDocument(pdf, 'application/pdf') as mupdf.PDFDocument;
    const pages: ParsedPage[] = [];
    try {
      for (const pageNumber of pageNumbers) {
        if (signal?.aborted) {
          throw new IngestError('SCAN_UNREADABLE', 'OCR was cancelled.');
        }
        const page = source.loadPage(pageNumber - 1);
        const matrix = mupdf.Matrix.scale(this.dpi / 72, this.dpi / 72);
        const pixmap = page.toPixmap(matrix, mupdf.ColorSpace.DeviceRGB, false);
        const png = pixmap.asPNG();
        const worker = await this.getWorker();
        const result = await worker.recognize(png);
        pages.push({
          pageNumber,
          text: cleanText(result.data.text ?? ''),
        });
        (pixmap as unknown as { destroy?: () => void }).destroy?.();
        (page as unknown as { destroy?: () => void }).destroy?.();
      }
    } catch (error) {
      if (error instanceof IngestError) throw error;
      throw new IngestError(
        'SCAN_UNREADABLE',
        'We could not read the text in this scan. Try a clearer scan.',
      );
    } finally {
      (source as unknown as { destroy?: () => void }).destroy?.();
    }

    if (pages.every((page) => page.text.trim().length === 0)) {
      throw new IngestError(
        'SCAN_UNREADABLE',
        'We could not read the text in this scan. Try a clearer scan.',
      );
    }
    return { pages };
  }

  async terminate(): Promise<void> {
    if (!this.workerPromise) return;
    const worker = await this.workerPromise.catch(() => null);
    this.workerPromise = null;
    await worker?.terminate().catch(() => undefined);
  }

  private getWorker(): Promise<TesseractWorker> {
    if (!this.workerPromise) {
      this.workerPromise = (async () => {
        const module = (await import('tesseract.js')) as unknown as TesseractModule;
        return module.createWorker(this.lang);
      })();
    }
    return this.workerPromise;
  }
}
