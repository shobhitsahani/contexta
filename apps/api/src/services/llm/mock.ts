/**
 * Deterministic mock model.
 *
 * Used by `LLM_MOCK=1` for local UI work and by tests that need a stream
 * without network access. It never reads a real key.
 */

import type {
  LLMProvider,
  LLMStreamChunk,
  LLMStreamRequest,
} from './provider.js';

const MOCK_ANSWER =
  'STATUS: ANSWERED\n\nThe uploaded document covers this topic. This is a deterministic mock answer used for local development [1].';

const MOCK_MISS =
  'STATUS: NOT_IN_DOC\n\nI could not find that in the uploaded documents. This is a deterministic mock answer used for local development.';

function words(text: string): string[] {
  return text.split(/(\s+)/).filter(Boolean);
}

/** Deterministic mock provider for `LLM_MOCK=1` and offline tests. */
export class MockLLMProvider implements LLMProvider {
  readonly id = 'mock';

  async *stream(request: LLMStreamRequest): AsyncIterable<LLMStreamChunk> {
    const answer = /not in|missing|unknown|unrelated/i.test(
      request.messages[request.messages.length - 1]?.content ?? '',
    )
      ? MOCK_MISS
      : MOCK_ANSWER;
    for (const part of words(answer)) {
      if (request.signal?.aborted) throw new Error('Aborted');
      yield { text: part };
    }
    yield { usage: { in: 20, out: Math.ceil(answer.length / 4) } };
  }
}
