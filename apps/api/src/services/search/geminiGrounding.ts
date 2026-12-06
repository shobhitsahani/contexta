import { AppError } from '../../lib/errors.js';
import { cleanSources } from './tavily.js';
import {
  WEB_SEARCH_PROMPT,
  type WebSearchChunk,
  type WebSearchRequest,
  type WebSearchStrategy,
  type WebSource,
} from './types.js';

interface GeminiGroundingOptions {
  timeoutMs?: number;
}

interface GeminiPart {
  text?: string;
}

interface GeminiCandidate {
  content?: { parts?: GeminiPart[] };
  groundingMetadata?: {
    groundingChunks?: Array<{
      web?: { uri?: string; title?: string };
    }>;
  };
}

/**
 * Gemini Google Search grounding.
 *
 * Only the user's question and recent conversation are sent. Grounding source
 * links come from `groundingMetadata`, never from model output.
 */
export class GeminiGroundingStrategy implements WebSearchStrategy {
  readonly id = 'gemini-grounding';

  constructor(private readonly options: GeminiGroundingOptions = {}) {}

  async *answer(request: WebSearchRequest): AsyncIterable<WebSearchChunk> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      request.model,
    )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(request.apiKey)}`;

    const contents = request.history.slice(-4).map((message) => ({
      role: message.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: message.content }],
    }));
    contents.push({ role: 'user', parts: [{ text: request.question }] });

    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      this.options.timeoutMs ?? 30_000,
    );
    const onAbort = () => controller.abort();
    request.signal?.addEventListener('abort', onAbort, { once: true });

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents,
          systemInstruction: { parts: [{ text: WEB_SEARCH_PROMPT }] },
          tools: [{ google_search: {} }],
          generationConfig: { temperature: 0.3, maxOutputTokens: 2048 },
        }),
        signal: controller.signal,
      });

      if (response.status === 429) {
        throw AppError.searchRateLimited();
      }
      if (!response.ok) {
        throw AppError.searchProviderDown();
      }
      if (!response.body) {
        throw AppError.searchProviderDown();
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let tokensIn = 0;
      let tokensOut = 0;
      const rawSources: Array<{ title: string; url: string }> = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const payload = line.slice(6).trim();
          if (!payload || payload === '[DONE]') continue;
          let parsed: {
            candidates?: GeminiCandidate[];
            usageMetadata?: {
              promptTokenCount?: number;
              candidatesTokenCount?: number;
            };
          };
          try {
            parsed = JSON.parse(payload);
          } catch {
            continue;
          }
          const candidate = parsed.candidates?.[0];
          const parts = candidate?.content?.parts ?? [];
          const text = parts.map((part) => part.text ?? '').join('');
          if (text) {
            yield { text };
          }
          for (const chunk of candidate?.groundingMetadata?.groundingChunks ?? []) {
            if (chunk.web?.uri) {
              rawSources.push({
                title: chunk.web.title ?? chunk.web.uri,
                url: chunk.web.uri,
              });
            }
          }
          if (parsed.usageMetadata) {
            tokensIn = parsed.usageMetadata.promptTokenCount ?? tokensIn;
            tokensOut = parsed.usageMetadata.candidatesTokenCount ?? tokensOut;
          }
        }
      }

      if (tokensIn > 0 || tokensOut > 0) {
        yield { usage: { in: tokensIn, out: tokensOut } };
      }
      const sources: WebSource[] = cleanSources(
        rawSources.map((source) => ({ ...source, content: '' })),
      );
      yield { sources };
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw AppError.searchProviderDown();
    } finally {
      clearTimeout(timeout);
      request.signal?.removeEventListener('abort', onAbort);
    }
  }
}
