/**
 * Vercel AI SDK implementation of `LlmClient`.
 *
 * One place builds the provider model, so Gemini, OpenAI, Anthropic and any
 * OpenAI-compatible endpoint share streaming, usage normalization and error
 * mapping. Keys stay in memory and are never logged.
 */

import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { generateText, streamText, type LanguageModel } from 'ai';
import { getEnv, isLocalLlmUrlsAllowed, type Env } from '../../config/env.js';
import { normalizeUsage } from '../../lib/tokens.js';
import type {
  LlmClient,
  LlmGenerateResult,
  LlmStreamChunk,
  LlmStreamRequest,
} from './aiTypes.js';
import { mapLlmError, redactLlmError } from './errors.js';
import type { ResolvedChatCredentials } from './resolver.js';
import { createSafeFetch } from './ssrf.js';

export class AiSdkLlmClient implements LlmClient {
  private readonly safeFetch: typeof fetch;

  constructor(options: { fetch?: typeof fetch } = {}) {
    this.safeFetch =
      options.fetch ??
      createSafeFetch({
        allowInsecureLocalhost: () => isLocalLlmUrlsAllowed(getEnv()),
      });
  }

  private modelFor(credentials: ResolvedChatCredentials): LanguageModel {
    switch (credentials.provider) {
      case 'gemini':
        return createGoogleGenerativeAI({ apiKey: credentials.apiKey })(
          credentials.model,
        );
      case 'openai':
        return createOpenAI({ apiKey: credentials.apiKey })(credentials.model);
      case 'anthropic':
        return createAnthropic({ apiKey: credentials.apiKey })(
          credentials.model,
        );
      case 'openai_compatible':
        if (!credentials.baseUrl) {
          throw mapLlmError(
            new Error('A base URL is required for OpenAI-compatible providers.'),
          );
        }
        return createOpenAI({
          apiKey: credentials.apiKey,
          baseURL: credentials.baseUrl,
          fetch: this.safeFetch,
        })(credentials.model);
      default:
        throw mapLlmError(
          new Error(`Unsupported provider: ${credentials.provider}`),
        );
    }
  }

  async *stream(request: LlmStreamRequest): AsyncIterable<LlmStreamChunk> {
    try {
      const result = streamText({
        model: this.modelFor(request.credentials),
        system: request.system,
        messages: request.messages,
        abortSignal: request.signal,
        maxOutputTokens: request.maxOutputTokens,
        temperature: request.temperature ?? 0.2,
        maxRetries: 1,
      });

      for await (const text of result.textStream) {
        if (text) yield { text };
      }

      const usage = normalizeUsage(await result.usage);
      yield { usage: { in: usage.inputTokens, out: usage.outputTokens } };
    } catch (error) {
      const mapped = mapLlmError(error);
      mapped.message = redactLlmError(mapped.message);
      throw mapped;
    }
  }

  async generate(request: LlmStreamRequest): Promise<LlmGenerateResult> {
    try {
      const result = await generateText({
        model: this.modelFor(request.credentials),
        system: request.system,
        messages: request.messages,
        abortSignal: request.signal,
        maxOutputTokens: request.maxOutputTokens,
        temperature: request.temperature ?? 0.2,
        maxRetries: 1,
      });
      const usage = normalizeUsage(result.usage);
      return {
        text: result.text,
        usage: { in: usage.inputTokens, out: usage.outputTokens },
      };
    } catch (error) {
      throw mapLlmError(error);
    }
  }
}

export function createLlmClient(_env: Env): LlmClient {
  return new AiSdkLlmClient();
}
