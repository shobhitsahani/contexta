import type { LLMProvider } from '../llm/index.js';
import { GeminiGroundingStrategy } from './geminiGrounding.js';
import { MockSearchStrategy } from './mock.js';
import { TavilyStrategy, createHttpTavilyClient } from './tavily.js';
import type { WebSearchChunk, WebSearchRequest, WebSearchStrategy } from './types.js';

export * from './types.js';
export * from './privacy.js';
export { GeminiGroundingStrategy } from './geminiGrounding.js';
export { TavilyStrategy, createHttpTavilyClient, cleanSources } from './tavily.js';
export { MockSearchStrategy } from './mock.js';
export {
  TAVILY_PROVIDER,
  TAVILY_BYOK_USAGE_PROVIDER,
  HttpTavilyKeyValidator,
  getUserTavilyKey,
  getWebSearchUsage,
  type TavilyKeyValidator,
  type HttpTavilyKeyValidatorOptions,
} from './tavilyKey.js';

export interface StrategyOptions {
  provider: LLMProvider;
  providerId: string;
  tavilyApiKey?: string;
  userTavilyApiKey?: string;
  tavilyMaxResults?: number;
  searchTimeoutMs?: number;
}

/**
 * Runs the primary strategy and, only when it fails before yielding anything,
 * falls back to a second one. Used so a Gemini project whose Search grounding
 * quota is exhausted can still answer via Tavily — but only when the operator
 * configured a Tavily key (see createWebSearchStrategy).
 */
export class FallbackWebSearchStrategy implements WebSearchStrategy {
  readonly id: string;

  constructor(
    private readonly primary: WebSearchStrategy,
    private readonly fallback: WebSearchStrategy,
  ) {
    this.id = `${primary.id}+fallback:${fallback.id}`;
  }

  async *answer(request: WebSearchRequest): AsyncIterable<WebSearchChunk> {
    let yielded = false;
    try {
      for await (const chunk of this.primary.answer(request)) {
        yielded = true;
        yield chunk;
      }
    } catch (error) {
      // Once text has streamed, a fallback would duplicate the answer.
      if (yielded) throw error;
      yield* this.fallback.answer(request);
    }
  }
}

/**
 * Pick the strategy for the provider that is answering this question.
 * Gemini uses grounding; every other provider uses Tavily.
 */
export function createWebSearchStrategy(
  options: StrategyOptions,
): WebSearchStrategy {
  // LLM_MOCK runs (tests / local UI) never touch the network.
  if (options.providerId === 'mock') {
    return new MockSearchStrategy();
  }

  const tavily = (apiKey: string): TavilyStrategy =>
    new TavilyStrategy({
      client: createHttpTavilyClient({
        apiKey,
        timeoutMs: options.searchTimeoutMs,
      }),
      llm: options.provider,
      maxResults: options.tavilyMaxResults,
    });

  // User-supplied Tavily BYOK key works seamlessly across all LLM providers.
  if (options.userTavilyApiKey?.trim()) {
    return tavily(options.userTavilyApiKey.trim());
  }

  if (options.providerId === 'gemini') {
    const grounding = new GeminiGroundingStrategy({
      timeoutMs: options.searchTimeoutMs,
    });
    // Grounding quota is per Google project and can be zero on free projects.
    // When the operator configured a Tavily key, use it as a fallback so web
    // search still works; without a Tavily key behaviour is unchanged.
    return options.tavilyApiKey?.trim()
      ? new FallbackWebSearchStrategy(grounding, tavily(options.tavilyApiKey))
      : grounding;
  }

  return tavily(options.tavilyApiKey ?? '');
}
