import { AppError } from '../../lib/errors.js';

const MAX_QUERY_LENGTH = 200;
const COPIED_RUN_LENGTH = 40;

function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * The search provider may only receive a short standalone query. This guard
 * rejects queries that are too long or that copy a 40-character run from the
 * user's documents, so document text cannot leak through the query writer.
 */
export function assertSearchQuerySafe(
  query: string,
  documentTexts: string[] = [],
): string {
  const trimmed = query.replace(/\s+/g, ' ').trim();
  if (!trimmed) {
    throw AppError.badRequest('The search query was empty.');
  }
  if (trimmed.length > MAX_QUERY_LENGTH) {
    throw AppError.badRequest(
      `The search query must be at most ${MAX_QUERY_LENGTH} characters.`,
    );
  }

  const normalizedQuery = normalize(trimmed);
  for (const documentText of documentTexts) {
    const normalizedDoc = normalize(documentText);
    if (normalizedDoc.length < COPIED_RUN_LENGTH) continue;
    // Sliding window over the document keeps the check cheap for long texts.
    for (
      let index = 0;
      index + COPIED_RUN_LENGTH <= normalizedDoc.length;
      index += 20
    ) {
      const run = normalizedDoc.slice(index, index + COPIED_RUN_LENGTH);
      if (normalizedQuery.includes(run)) {
        throw AppError.badRequest(
          'The search query copied text from your documents.',
        );
      }
    }
  }

  return trimmed;
}

export const SEARCH_PRIVACY_LIMITS = {
  MAX_QUERY_LENGTH,
  COPIED_RUN_LENGTH,
} as const;
