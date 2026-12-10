/**
 * Provider-independent LLM errors.
 *
 * The chat route and the settings validator both map provider failures through
 * here, so a bad key, a rate limit and an overloaded provider reach the client
 * with a stable code instead of a raw SDK string.
 */

import type { ErrorCode } from '@contexta/shared';

export type LlmErrorCode =
  | 'LLM_KEY_INVALID'
  | 'LLM_RATE_LIMITED'
  | 'LLM_MODEL_NOT_FOUND'
  | 'LLM_CONTEXT_TOO_LONG'
  | 'LLM_PROVIDER_DOWN'
  | 'LLM_BLOCKED_CONTENT'
  | 'PROVIDER_ERROR';

export class LlmError extends Error {
  readonly code: LlmErrorCode;
  readonly status: number;
  readonly retryable: boolean;

  constructor(
    code: LlmErrorCode,
    message: string,
    options: { status?: number; retryable?: boolean; cause?: unknown } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = 'LlmError';
    this.code = code;
    this.status = options.status ?? 502;
    this.retryable = options.retryable ?? false;
  }
}

interface ErrorLike {
  statusCode?: number;
  status?: number;
  message?: string;
  responseBody?: string;
  cause?: unknown;
  data?: unknown;
}

function statusOf(error: ErrorLike): number | undefined {
  if (typeof error.statusCode === 'number') return error.statusCode;
  if (typeof error.status === 'number') return error.status;
  const cause = error.cause as ErrorLike | undefined;
  if (cause && typeof cause.statusCode === 'number') return cause.statusCode;
  return undefined;
}

function textOf(error: unknown): string {
  if (typeof error === 'string') return error;
  if (!error || typeof error !== 'object') return '';
  const value = error as ErrorLike;
  return [value.message, value.responseBody]
    .filter((part): part is string => typeof part === 'string')
    .join(' ')
    .slice(0, 2000);
}

/** REST adapters throw `new Error('<Provider> API error <status>: …')` with no numeric status field. */
function statusInMessage(message: string): number | undefined {
  const match = /^[\w ]*?api error\s+(\d{3})\b/i.exec(message);
  return match ? Number(match[1]) : undefined;
}

/**
 * Maps an AI SDK / provider error to a stable code. Order matters: a 429 that
 * mentions "quota" is still a rate limit for the user, while a 402 is a
 * billing/quota problem on the key.
 */
export function mapLlmError(error: unknown): LlmError {
  if (error instanceof LlmError) return error;

  const message = textOf(error);
  const status = statusOf((error ?? {}) as ErrorLike) ?? statusInMessage(message);
  const lower = message.toLowerCase();

  if (
    status === 401 ||
    status === 403 ||
    /invalid api key|incorrect api key|api key not valid|authentication|unauthorized|permission denied/.test(
      lower,
    )
  ) {
    return new LlmError(
      'LLM_KEY_INVALID',
      'That API key was rejected by the provider. Check it in Settings.',
      { status: 400, cause: error },
    );
  }

  if (
    status === 429 ||
    /rate limit|too many requests|resource_exhausted|quota exceeded/.test(lower)
  ) {
    return new LlmError(
      'LLM_RATE_LIMITED',
      'The provider is rate limiting this key. Wait a moment and retry.',
      { status: 429, retryable: true, cause: error },
    );
  }

  if (
    /context length|context window|too many tokens|maximum context|input is too long/.test(
      lower,
    )
  ) {
    return new LlmError(
      'LLM_CONTEXT_TOO_LONG',
      'This chat is too large for the selected model. Remove a document or start a new chat.',
      { status: 400, cause: error },
    );
  }

  if (
    status === 404 ||
    /model not found|does not exist|unknown model|invalid model|no longer available/.test(lower)
  ) {
    return new LlmError(
      'LLM_MODEL_NOT_FOUND',
      'The selected model is not available to this key. Pick another model in Settings.',
      { status: 400, cause: error },
    );
  }

  if (
    status === 400 &&
    /content filter|safety|blocked|policy violation/.test(lower)
  ) {
    return new LlmError(
      'LLM_BLOCKED_CONTENT',
      'The provider blocked this answer. Rephrase the question and retry.',
      { status: 400, cause: error },
    );
  }

  if (
    (status !== undefined && status >= 500) ||
    /overloaded|service unavailable|bad gateway|upstream|timeout|timed out|econnreset|enotfound|fetch failed/.test(
      lower,
    )
  ) {
    return new LlmError(
      'LLM_PROVIDER_DOWN',
      'The model provider is unavailable right now. Try again in a moment.',
      { status: 502, retryable: true, cause: error },
    );
  }

  return new LlmError(
    'PROVIDER_ERROR',
    'The model provider returned an error. Try again.',
    { status: 502, retryable: true, cause: error },
  );
}

const SECRET_PATTERNS: Array<[RegExp, string]> = [
  [/key=\S+/gi, 'key=***'],
  [/Bearer\s+\S+/gi, 'Bearer ***'],
  [/\bsk-[A-Za-z0-9_-]{8,}\b/g, 'sk-***'],
  [/\bAIza[A-Za-z0-9_-]{10,}\b/g, 'AIza***'],
  [/\bxox[baprs]-[A-Za-z0-9-]{8,}\b/g, 'xox-***'],
];

/** Removes anything that looks like a credential before a message is logged or streamed. */
export function redactLlmError(message: string): string {
  return SECRET_PATTERNS.reduce(
    (value, [pattern, replacement]) => value.replace(pattern, replacement),
    message,
  ).slice(0, 500);
}

export function llmErrorCode(error: LlmError): ErrorCode {
  return error.code;
}
