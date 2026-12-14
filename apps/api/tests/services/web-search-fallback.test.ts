import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/lib/errors.js';
import {
  FallbackWebSearchStrategy,
  GeminiGroundingStrategy,
  MockSearchStrategy,
  TavilyStrategy,
  createWebSearchStrategy,
  type WebSearchChunk,
  type WebSearchRequest,
  type WebSearchStrategy,
} from '../../src/services/search/index.js';
import type { LLMProvider } from '../../src/services/llm/index.js';

const request: WebSearchRequest = {
  question: 'What is backend development?',
  history: [],
  provider: 'gemini',
  model: 'gemini-3.5-flash-lite',
  apiKey: 'test-key',
};

const fakeProvider = {
  id: 'gemini',
  stream: async function* () {
    yield { text: 'unused' };
  },
} as unknown as LLMProvider;

async function collect(
  strategy: WebSearchStrategy,
): Promise<WebSearchChunk[]> {
  const chunks: WebSearchChunk[] = [];
  for await (const chunk of strategy.answer(request)) chunks.push(chunk);
  return chunks;
}

describe('FallbackWebSearchStrategy', () => {
  it('uses the fallback when the primary fails before yielding', async () => {
    const primary: WebSearchStrategy = {
      id: 'primary',
      answer() {
        return {
          [Symbol.asyncIterator]() {
            return {
              async next() {
                throw AppError.searchRateLimited();
              },
            };
          },
        };
      },
    };
    const fallback: WebSearchStrategy = {
      id: 'fallback',
      async *answer() {
        yield { text: 'from fallback' };
        yield { sources: [{ title: 'Example', url: 'https://example.com' }] };
      },
    };

    const chunks = await collect(new FallbackWebSearchStrategy(primary, fallback));

    expect(chunks).toEqual([
      { text: 'from fallback' },
      { sources: [{ title: 'Example', url: 'https://example.com' }] },
    ]);
  });

  it('does not fall back once text has streamed', async () => {
    let fallbackUsed = false;
    const primary: WebSearchStrategy = {
      id: 'primary',
      async *answer() {
        yield { text: 'partial' };
        throw AppError.searchProviderDown();
      },
    };
    const fallback: WebSearchStrategy = {
      id: 'fallback',
      async *answer() {
        fallbackUsed = true;
        yield { text: 'from fallback' };
      },
    };

    const seen: string[] = [];
    await expect(async () => {
      for await (const chunk of new FallbackWebSearchStrategy(primary, fallback).answer(request)) {
        if (chunk.text) seen.push(chunk.text);
      }
    }).rejects.toMatchObject({ code: 'SEARCH_PROVIDER_DOWN' });
    expect(seen).toEqual(['partial']);
    expect(fallbackUsed).toBe(false);
  });
});

describe('createWebSearchStrategy', () => {
  it('wraps Gemini grounding with a Tavily fallback when a Tavily key is configured', () => {
    const strategy = createWebSearchStrategy({
      providerId: 'gemini',
      provider: fakeProvider,
      tavilyApiKey: 'tvly-test',
    });
    expect(strategy).toBeInstanceOf(FallbackWebSearchStrategy);
    expect(strategy.id).toContain('tavily');
  });

  it('uses plain grounding when no Tavily key is configured', () => {
    const strategy = createWebSearchStrategy({
      providerId: 'gemini',
      provider: fakeProvider,
    });
    expect(strategy).toBeInstanceOf(GeminiGroundingStrategy);
  });

  it('uses Tavily for non-Gemini providers and mock for mock', () => {
    expect(
      createWebSearchStrategy({ providerId: 'openai', provider: fakeProvider }),
    ).toBeInstanceOf(TavilyStrategy);
    expect(
      createWebSearchStrategy({ providerId: 'mock', provider: fakeProvider }),
    ).toBeInstanceOf(MockSearchStrategy);
  });
});
