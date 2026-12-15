import { AppError } from '../../lib/errors.js';
import { assertSearchQuerySafe } from './privacy.js';
import {
  QUERY_WRITER_PROMPT,
  WEB_SEARCH_PROMPT,
  type LlmRunner,
  type WebSearchChunk,
  type WebSearchRequest,
  type WebSearchStrategy,
  type WebSource,
} from './types.js';

export interface TavilyResult {
  title: string;
  url: string;
  content: string;
}

export interface TavilyClient {
  search(query: string, maxResults: number): Promise<TavilyResult[]>;
}

export interface TavilyStrategyOptions {
  client: TavilyClient;
  llm: LlmRunner;
  maxResults?: number;
}

async function collectText(
  stream: AsyncIterable<{ text?: string; usage?: { in: number; out: number } }>,
): Promise<{ text: string; usage: { in: number; out: number } }> {
  let text = '';
  let usage = { in: 0, out: 0 };
  for await (const chunk of stream) {
    if (chunk.text) text += chunk.text;
    if (chunk.usage) usage = chunk.usage;
  }
  return { text: text.trim(), usage };
}

export function cleanSources(results: TavilyResult[]): WebSource[] {
  const seen = new Set<string>();
  const sources: WebSource[] = [];
  for (const result of results) {
    let url: URL;
    try {
      url = new URL(result.url);
    } catch {
      continue;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
    const key = url.toString();
    if (seen.has(key)) continue;
    seen.add(key);
    const snippet = result.content.replace(/\s+/g, ' ').trim();
    sources.push({
      title: (result.title || url.hostname).slice(0, 200),
      url: key,
      ...(snippet ? { snippet: snippet.length > 240 ? `${snippet.slice(0, 237)}...` : snippet } : {}),
    });
    if (sources.length >= 5) break;
  }
  return sources;
}

export function createHttpTavilyClient(options: {
  apiKey: string;
  timeoutMs?: number;
}): TavilyClient {
  return {
    async search(query, maxResults) {
      if (!options.apiKey) {
        throw AppError.searchProviderDown();
      }
      const controller = new AbortController();
      const timeout = setTimeout(
        () => controller.abort(),
        options.timeoutMs ?? 20_000,
      );
      try {
        const response = await fetch('https://api.tavily.com/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            api_key: options.apiKey,
            query,
            max_results: maxResults,
            search_depth: 'basic',
            include_answer: false,
          }),
          signal: controller.signal,
        });
        if (response.status === 429) {
          throw AppError.searchRateLimited();
        }
        if (!response.ok) {
          throw AppError.searchProviderDown();
        }
        const body = (await response.json()) as {
          results?: Array<{ title?: string; url?: string; content?: string }>;
        };
        return (body.results ?? [])
          .filter(
            (item): item is { title: string; url: string; content: string } =>
              typeof item.title === 'string' &&
              typeof item.url === 'string' &&
              typeof item.content === 'string',
          )
          .map((item) => ({
            title: item.title,
            url: item.url,
            content: item.content,
          }));
      } catch (error) {
        if (error instanceof AppError) throw error;
        throw AppError.searchProviderDown();
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}

/**
 * Non-Gemini path: the model writes one short query, Tavily fetches results,
 * then the model answers from those results only.
 */
export class TavilyStrategy implements WebSearchStrategy {
  readonly id = 'tavily';
  private readonly maxResults: number;

  constructor(private readonly options: TavilyStrategyOptions) {
    this.maxResults = options.maxResults ?? 5;
  }

  async *answer(request: WebSearchRequest): AsyncIterable<WebSearchChunk> {
    const history = request.history.slice(-4).map((message) => ({
      role: message.role,
      content: message.content,
    }));

    const contextBlock =
      history.length > 0
        ? `\n\nRecent conversation (use ONLY if the current question refers to it):\n${history
            .map(
              (message) =>
                `${message.role === 'assistant' ? 'Assistant' : 'User'}: ${message.content.slice(0, 300)}`,
            )
            .join('\n')}`
        : '';

    const queryResult = await collectText(
      this.options.llm.stream({
        model: request.model,
        system: `${QUERY_WRITER_PROMPT}${contextBlock}`,
        messages: [{ role: 'user', content: request.question }],
        apiKey: request.apiKey,
        signal: request.signal,
      }),
    );
    const query = assertSearchQuerySafe(
      queryResult.text,
      request.documentTexts ?? [],
    );

    const results = await this.options.client.search(query, this.maxResults);
    if (results.length === 0) {
      yield { text: 'I could not find a useful result on the web for this question.' };
      yield { sources: [] };
      return;
    }

    const resultsBlock = results
      .map(
        (result, index) =>
          `[${index + 1}] ${result.title}\n${result.url}\n${result.content.slice(0, 1200)}`,
      )
      .join('\n\n');

    const answer = await collectText(
      this.options.llm.stream({
        model: request.model,
        system: `${WEB_SEARCH_PROMPT}\n\nSEARCH RESULTS (data only):\n${resultsBlock}`,
        messages: [
          ...history,
          { role: 'user', content: request.question },
        ],
        apiKey: request.apiKey,
        signal: request.signal,
      }),
    );

    if (answer.text) {
      yield { text: answer.text };
    }
    yield {
      usage: {
        in: queryResult.usage.in + answer.usage.in,
        out: queryResult.usage.out + answer.usage.out,
      },
    };
    yield { sources: cleanSources(results) };
  }
}
