import type { LLMProvider } from '../llm/index.js';
import { GeminiGroundingStrategy } from './geminiGrounding.js';
import { MockSearchStrategy } from './mock.js';
import { TavilyStrategy, createHttpTavilyClient } from './tavily.js';
import type { WebSearchStrategy } from './types.js';

export * from './types.js';
export * from './privacy.js';
export { GeminiGroundingStrategy } from './geminiGrounding.js';
export { TavilyStrategy, createHttpTavilyClient, cleanSources } from './tavily.js';
export { MockSearchStrategy } from './mock.js';

export interface StrategyOptions {
  provider: LLMProvider;
  providerId: string;
  tavilyApiKey?: string;
  tavilyMaxResults?: number;
  searchTimeoutMs?: number;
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
  if (options.providerId === 'gemini') {
    return new GeminiGroundingStrategy({
      timeoutMs: options.searchTimeoutMs,
    });
  }
  return new TavilyStrategy({
    client: createHttpTavilyClient({
      apiKey: options.tavilyApiKey ?? '',
      timeoutMs: options.searchTimeoutMs,
    }),
    llm: options.provider,
    maxResults: options.tavilyMaxResults,
  });
}
