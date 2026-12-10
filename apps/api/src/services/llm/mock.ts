/**
 * Deterministic mock model.
 *
 * Used by `LLM_MOCK=1` for local UI work and by tests that need a stream
 * without network access. It never reads a real key.
 */

import type {
  LlmClient,
  LlmGenerateResult,
  LlmStreamChunk,
  LlmStreamRequest,
} from './aiTypes.js';
import type {
  LLMProvider,
  LLMStreamChunk as LegacyChunk,
  LLMStreamRequest as LegacyRequest,
} from './provider.js';

const MOCK_ANSWER =
  'STATUS: ANSWERED\n\nThe uploaded document covers this topic. This is a deterministic mock answer used for local development [1].';

const MOCK_MISS =
  'STATUS: NOT_IN_DOC\n\nI could not find that in the uploaded documents. This is a deterministic mock answer used for local development.';

function pickAnswer(request: LlmStreamRequest): string {
  const question = [...request.messages]
    .reverse()
    .find((message) => message.role === 'user')?.content;
  if (!question) return MOCK_MISS;
  const lower = question.toLowerCase();
  if (/not in|missing|unknown|unrelated/.test(lower)) return MOCK_MISS;
  return MOCK_ANSWER;
}

function words(text: string): string[] {
  return text.split(/(\s+)/).filter(Boolean);
}

export class MockLlmClient implements LlmClient {
  async *stream(request: LlmStreamRequest): AsyncIterable<LlmStreamChunk> {
    const answer = pickAnswer(request);
    for (const part of words(answer)) {
      if (request.signal?.aborted) throw new Error('Aborted');
      yield { text: part };
    }
    yield { usage: { in: 20, out: Math.ceil(answer.length / 4) } };
  }

  async generate(request: LlmStreamRequest): Promise<LlmGenerateResult> {
    const text = pickAnswer(request);
    return { text, usage: { in: 20, out: Math.ceil(text.length / 4) } };
  }
}

/** Adapter for the legacy provider registry used by the chat route. */
export class MockLLMProvider implements LLMProvider {
  readonly id = 'mock';

  async *stream(request: LegacyRequest): AsyncIterable<LegacyChunk> {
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
