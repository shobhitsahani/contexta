import { LIMITS } from '@contexta/shared';
import { PDFParse } from 'pdf-parse';
import { cleanText } from './clean.js';
import { IngestError, type ParsedPage } from './types.js';

export interface PdfTextResult {
  pages: ParsedPage[];
  pageCount: number;
  scanned: boolean;
  emptyPages: number;
}

interface PdfParsePage {
  num?: number;
  text?: string;
}

/**
 * Detects pages whose extracted text is unmapped-font / encoding corruption
 * (replacement glyphs, Private Use Area glyphs, or extreme symbol noise) so the
 * pipeline treats them as empty and routes to Vision / OCR.
 */
export function isCorruptedPdfText(text: string): boolean {
  const sample = text.trim().slice(0, 4000);
  if (!sample) return false;

  const nonWs = sample.replace(/\s+/g, '');
  if (!nonWs) return false;

  const replacementCount = (sample.match(/\uFFFD/g) || []).length;
  const puaCount = (sample.match(/[\uE000-\uF8FF]/g) || []).length;
  if ((replacementCount + puaCount) / nonWs.length > 0.15) {
    return true;
  }

  return false;
}

/**
 * Extracts text page by page. A page with fewer than the configured number of
 * characters counts as empty; if enough pages are empty the whole document is
 * treated as a scan and sent down the vision/OCR path.
 */
export async function parsePdfText(buffer: Buffer): Promise<PdfTextResult> {
  let parser: PDFParse | null = null;
  try {
    parser = new PDFParse({ data: buffer });
    const result = await parser.getText();
    const rawPages = (result.pages ?? []) as PdfParsePage[];
    const total = Math.max(result.total ?? 0, rawPages.length);

    const pages: ParsedPage[] = rawPages.map((page, index) => {
      const cleaned = cleanText(page.text ?? '');
      return {
        pageNumber: page.num ?? index + 1,
        text: isCorruptedPdfText(cleaned) ? '' : cleaned,
      };
    });

    if (pages.length === 0 && result.text) {
      const cleaned = cleanText(result.text);
      pages.push({
        pageNumber: 1,
        text: isCorruptedPdfText(cleaned) ? '' : cleaned,
      });
    }

    const pageCount = Math.max(total, pages.length);
    const emptyPages = pages.filter(
      (page) =>
        page.text.trim().length < LIMITS.SCANNED_PAGE_TEXT_THRESHOLD_CHARS,
    ).length;
    const scanned =
      pageCount > 0 &&
      emptyPages / pageCount >= LIMITS.SCANNED_PAGE_RATIO_THRESHOLD;

    return { pages, pageCount, scanned, emptyPages };
  } catch (error) {
    throw mapPdfError(error);
  } finally {
    if (parser) {
      await parser.destroy().catch(() => undefined);
    }
  }
}

function mapPdfError(error: unknown): IngestError {
  const name =
    error && typeof error === 'object' && 'name' in error
      ? String((error as { name?: unknown }).name)
      : '';
  const message =
    error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();

  if (
    name === 'PasswordException' ||
    message.includes('password') ||
    message.includes('encrypted')
  ) {
    return new IngestError(
      'PDF_ENCRYPTED',
      'This PDF is password protected. Remove the password and upload it again.',
    );
  }
  return new IngestError(
    'PDF_CORRUPT',
    'We could not open this PDF. Try saving it again from the original app.',
  );
}

/**
 * The text layer can be present but tiny (a cover page, for example). Only
 * whole-document scans go to vision; isolated empty pages keep the text path.
 */
export function mergeTextPages(pages: ParsedPage[], pageCount: number): ParsedPage[] {
  const byNumber = new Map<number, string>();
  for (const page of pages) {
    byNumber.set(page.pageNumber, page.text);
  }
  const merged: ParsedPage[] = [];
  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
    merged.push({ pageNumber, text: byNumber.get(pageNumber) ?? '' });
  }
  return merged;
}
