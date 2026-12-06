import type { ResolvedChatCredentials } from './resolver.js';

export interface LlmMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface LlmStreamRequest {
  system: string;
  messages: LlmMessage[];
  credentials: ResolvedChatCredentials;
  signal?: AbortSignal;
  maxOutputTokens?: number;
  temperature?: number;
}

export interface LlmUsage {
  in: number;
  out: number;
}

export interface LlmStreamChunk {
  text?: string;
  usage?: LlmUsage;
}

export interface LlmGenerateResult {
  text: string;
  usage: LlmUsage;
}

/**
 * The one interface every chat model goes through. Adapters own provider
 * quirks; callers only see text deltas and normalized usage.
 */
export interface LlmClient {
  stream(request: LlmStreamRequest): AsyncIterable<LlmStreamChunk>;
  generate(request: LlmStreamRequest): Promise<LlmGenerateResult>;
}
