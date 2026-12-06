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

    const pages: ParsedPage[] = rawPages.map((page, index) => ({
      pageNumber: page.num ?? index + 1,
      text: cleanText(page.text ?? ''),
    }));

    if (pages.length === 0 && result.text) {
      pages.push({ pageNumber: 1, text: cleanText(result.text) });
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
