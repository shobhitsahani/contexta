import mammoth from 'mammoth';
import { validateDocxDecompressedSize } from '../ingestion/validation.js';
import { cleanText } from './clean.js';
import { paginateText } from './text.js';
import { IngestError, type ParsedDocument } from './types.js';

interface MammothMarkdown {
  convertToMarkdown(input: { buffer: Buffer }): Promise<{ value: string }>;
}

/**
 * DOCX has no stable page model, so we keep headings/lists as markdown and
 * split into virtual pages. Refuses zip bombs before mammoth decompresses.
 */
export async function parseDocx(buffer: Buffer): Promise<ParsedDocument> {
  if (buffer.length === 0) {
    throw new IngestError('INGESTION_FAILED', 'This file is empty.');
  }
  try {
    validateDocxDecompressedSize(buffer);
  } catch {
    throw new IngestError(
      'DOC_TOO_LARGE',
      'This document is too large to unpack safely.',
    );
  }

  let text = '';
  try {
    const markdown = await (mammoth as unknown as MammothMarkdown).convertToMarkdown({
      buffer,
    });
    text = markdown.value ?? '';
  } catch {
    // Fall back to plain text below.
  }

  if (!text.trim()) {
    try {
      const raw = await mammoth.extractRawText({ buffer });
      text = raw.value ?? '';
    } catch {
      throw new IngestError(
        'INGESTION_FAILED',
        'We could not read this DOCX file. Try saving it again.',
      );
    }
  }

  const cleaned = cleanText(text);
  if (!cleaned) {
    throw new IngestError('INGESTION_FAILED', 'This DOCX file has no readable text.');
  }

  const pages = paginateText(cleaned);
  return {
    pages,
    method: 'text',
    warnings: ['Page numbers are approximate for DOCX files.'],
  };
}
