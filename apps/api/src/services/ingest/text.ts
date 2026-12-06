import iconv from 'iconv-lite';
import { cleanText } from './clean.js';
import { IngestError, type ParsedDocument, type ParsedPage } from './types.js';

const VIRTUAL_PAGE_CHARS = 3000;

/**
 * Decodes a text file without trusting the extension.
 *
 * Order: BOM -> valid UTF-8 -> UTF-16 heuristic -> windows-1252 fallback.
 * A file full of NUL bytes that is not UTF-16 is rejected as binary.
 */
export function decodeTextFile(buffer: Buffer): string {
  if (buffer.length === 0) {
    throw new IngestError('INGESTION_FAILED', 'This file is empty.');
  }

  if (
    buffer.length >= 3 &&
    buffer[0] === 0xef &&
    buffer[1] === 0xbb &&
    buffer[2] === 0xbf
  ) {
    return new TextDecoder('utf-8').decode(buffer.subarray(3));
  }
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(buffer.subarray(2));
  }
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(buffer.subarray(2));
  }

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    // Not valid UTF-8. UTF-16 without a BOM is common from Windows editors.
    const utf16 = tryDecodeUtf16WithoutBom(buffer);
    if (utf16 !== null) return utf16;

    // Legacy single-byte fallback. windows-1252 never throws.
    const fallback = iconv.decode(buffer, 'windows-1252');
    const replacementCount = (fallback.match(/\uFFFD/g) ?? []).length;
    if (replacementCount > fallback.length * 0.1) {
      throw new IngestError(
        'UNSUPPORTED_FILE_TYPE',
        'This text file uses an encoding we cannot read. Save it as UTF-8.',
      );
    }
    return fallback;
  }
}

function tryDecodeUtf16WithoutBom(buffer: Buffer): string | null {
  if (buffer.length < 4 || buffer.length % 2 !== 0) return null;
  let evenZeros = 0;
  let oddZeros = 0;
  const sample = Math.min(buffer.length, 4096);
  for (let i = 0; i < sample; i += 1) {
    if (buffer[i] === 0) {
      if (i % 2 === 0) evenZeros += 1;
      else oddZeros += 1;
    }
  }
  const pairs = sample / 2;
  if (oddZeros / pairs > 0.3 && evenZeros / pairs < 0.05) {
    return new TextDecoder('utf-16le').decode(buffer);
  }
  if (evenZeros / pairs > 0.3 && oddZeros / pairs < 0.05) {
    return new TextDecoder('utf-16be').decode(buffer);
  }
  return null;
}

/**
 * Splits text into virtual pages of about 3000 characters, at paragraph
 * boundaries where possible. DOCX and TXT have no stable pages.
 */
export function paginateText(input: string): ParsedPage[] {
  const text = cleanText(input);
  if (!text) return [];

  const paragraphs = text.split(/\n{2,}/);
  const pages: ParsedPage[] = [];
  let current = '';

  const flush = () => {
    const value = current.trim();
    if (value) pages.push({ pageNumber: pages.length + 1, text: value });
    current = '';
  };

  for (const paragraph of paragraphs) {
    if (!paragraph) continue;
    if (paragraph.length > VIRTUAL_PAGE_CHARS) {
      flush();
      for (const piece of splitOversized(paragraph)) {
        current = piece;
        flush();
      }
      continue;
    }
    const candidate = current ? `${current}\n\n${paragraph}` : paragraph;
    if (candidate.length > VIRTUAL_PAGE_CHARS && current) {
      flush();
      current = paragraph;
    } else {
      current = candidate;
    }
  }
  flush();
  return pages;
}

function splitOversized(paragraph: string): string[] {
  const sentences = paragraph.split(/(?<=[.!?])\s+/);
  const pieces: string[] = [];
  let current = '';
  for (const sentence of sentences) {
    if (sentence.length > VIRTUAL_PAGE_CHARS) {
      if (current) {
        pieces.push(current);
        current = '';
      }
      for (let i = 0; i < sentence.length; i += VIRTUAL_PAGE_CHARS) {
        pieces.push(sentence.slice(i, i + VIRTUAL_PAGE_CHARS));
      }
      continue;
    }
    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length > VIRTUAL_PAGE_CHARS && current) {
      pieces.push(current);
      current = sentence;
    } else {
      current = candidate;
    }
  }
  if (current) pieces.push(current);
  return pieces;
}

export function parseTxt(buffer: Buffer): ParsedDocument {
  const decoded = decodeTextFile(buffer);
  const pages = paginateText(decoded);
  if (pages.length === 0) {
    throw new IngestError('INGESTION_FAILED', 'This text file has no readable text.');
  }
  return {
    pages,
    method: 'text',
    warnings: ['Page numbers are approximate for text files.'],
  };
}
