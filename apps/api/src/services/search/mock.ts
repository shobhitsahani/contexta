import type {
  WebSearchChunk,
  WebSearchRequest,
  WebSearchStrategy,
} from './types.js';

/**
 * Deterministic strategy for tests and LLM_MOCK runs. No network access.
 */
export class MockSearchStrategy implements WebSearchStrategy {
  readonly id = 'mock';
  calls: WebSearchRequest[] = [];

  async *answer(request: WebSearchRequest): AsyncIterable<WebSearchChunk> {
    this.calls.push(request);
    yield { text: `WEB_ANSWER: ${request.question}` };
    yield { usage: { in: 12, out: 34 } };
    yield {
      sources: [
        { title: 'Example source', url: 'https://example.com/source' },
        { title: 'Second source', url: 'https://example.org/second' },
      ],
    };
  }
}
