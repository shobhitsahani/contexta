/**
 * OpenAI-compatible adapter for the legacy provider registry.
 *
 * Lets a user point Contexta at Ollama, OpenRouter, vLLM or any other endpoint
 * that implements `/chat/completions`. The base URL is validated by the
 * settings route before it is stored; this adapter only uses it.
 */

import { createOpenAI } from '@ai-sdk/openai';
import { streamText } from 'ai';
import { getEnv, isLocalLlmUrlsAllowed } from '../../config/env.js';
import { normalizeUsage } from '../../lib/tokens.js';
import { mapLlmError } from './errors.js';
import { createSafeFetch } from './ssrf.js';
import type {
  LLMProvider,
  LLMStreamChunk,
  LLMStreamRequest,
} from './provider.js';

export class OpenAICompatibleProvider implements LLMProvider {
  readonly id = 'openai_compatible';
  private readonly safeFetch: typeof fetch;

  constructor(options: { fetch?: typeof fetch } = {}) {
    this.safeFetch =
      options.fetch ??
      createSafeFetch({
        allowInsecureLocalhost: () => isLocalLlmUrlsAllowed(getEnv()),
      });
  }

  async *stream(request: LLMStreamRequest): AsyncIterable<LLMStreamChunk> {
    try {
      const provider = createOpenAI({
        apiKey: request.apiKey,
        baseURL: request.baseUrl,
        fetch: this.safeFetch,
      });
      const result = streamText({
        model: provider(request.model),
        system: request.system,
        messages: request.messages,
        abortSignal: request.signal,
        maxRetries: 1,
      });

      for await (const text of result.textStream) {
        if (text) yield { text };
      }
      const usage = normalizeUsage(await result.usage);
      yield { usage: { in: usage.inputTokens, out: usage.outputTokens } };
    } catch (error) {
      throw mapLlmError(error);
    }
  }
}
