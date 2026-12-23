import { GEval } from 'deepeval/metrics';
import { GeminiModel } from 'deepeval/models';
import { LLMTestCase, SingleTurnParams } from 'deepeval/test-case';
import { redactKey } from './rules.js';

export const DEFAULT_JUDGE_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_EVAL_DELAY_MS = 7000;

export const UNSUPPORTED_CLAIMS_STEPS: string[] = [
  'List every factual claim in the actual output.',
  'A claim is supported only if the retrieval context states it or it follows directly from the context. Your own knowledge does not count, even if the claim is true.',
  'Saying that information is missing is allowed. Correcting a false premise in the input using the context is allowed.',
  'Guesses, hedged guesses ("probably", "typically") and repeating a false premise as fact are unsupported.',
  'Fail if any claim is unsupported. Otherwise pass.',
];

export interface SanitizedError {
  name: string;
  message: string;
  stack?: string;
}

export interface RetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  onRetry?: (attempt: number, delayMs: number, err: unknown) => void;
}

export interface JudgeMeasurement {
  score: number;
  reason: string;
  success: boolean;
}

export interface EvaluateWithJudgeParams {
  question: string;
  actualOutputBody: string;
  retrievalContext: string[];
  metric: GEval;
}

/**
 * Reads `FREE_CHAT_API_KEY` directly from `process.env` without calling `getEnv()`.
 * Throws a clear error if missing, empty, or `'test-key'`. Never prints the key.
 */
export function getEvalApiKey(): string {
  const apiKey = process.env.FREE_CHAT_API_KEY?.trim() ?? '';
  if (!apiKey || apiKey === 'test-key') {
    throw new Error(
      'FREE_CHAT_API_KEY is required for evals (must be non-empty and not "test-key").',
    );
  }
  return apiKey;
}

export function getEvalJudgeModel(): string {
  const model = process.env.EVAL_JUDGE_MODEL?.trim();
  return model && model.length > 0 ? model : DEFAULT_JUDGE_MODEL;
}

export function getEvalDelayMs(): number {
  const raw = process.env.EVAL_DELAY_MS?.trim();
  if (!raw) return DEFAULT_EVAL_DELAY_MS;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(
      `EVAL_DELAY_MS must be an integer >= 0 (received "${raw}").`,
    );
  }
  return parsed;
}

export function createJudgeModel(): GeminiModel {
  const apiKey = getEvalApiKey();
  const judgeModel = getEvalJudgeModel();
  return new GeminiModel({ model: judgeModel, apiKey });
}

export function createUnsupportedClaimsMetric(model: GeminiModel): GEval {
  return new GEval({
    name: 'Unsupported claims',
    strictMode: true,
    evaluationParams: [
      SingleTurnParams.INPUT,
      SingleTurnParams.ACTUAL_OUTPUT,
      SingleTurnParams.RETRIEVAL_CONTEXT,
    ],
    evaluationSteps: UNSUPPORTED_CLAIMS_STEPS,
    model,
    showIndicator: false,
  });
}

export function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getErrorStatus(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const record = err as Record<string, unknown>;
  if (typeof record.status === 'number') return record.status;
  if (typeof record.statusCode === 'number') return record.statusCode;
  if (record.cause && typeof record.cause === 'object') {
    return getErrorStatus(record.cause);
  }
  return undefined;
}

function collectErrorText(err: unknown): string {
  if (typeof err === 'string') return err;
  if (!err || typeof err !== 'object') return String(err ?? '');
  const record = err as Record<string, unknown>;
  const parts: string[] = [];
  if (typeof record.message === 'string') parts.push(record.message);
  if (typeof record.body === 'string') parts.push(record.body);
  if (record.error !== undefined) {
    try {
      parts.push(JSON.stringify(record.error));
    } catch {
      // ignore unserializable error details
    }
  }
  if (record.cause) {
    parts.push(collectErrorText(record.cause));
  }
  return parts.join(' ');
}

function hasStatus429(err: unknown, text: string): boolean {
  const status = getErrorStatus(err);
  if (status !== undefined) return status === 429;
  return (
    /\b429\b/.test(text) || /RESOURCE_EXHAUSTED/i.test(text)
  );
}

function hasStatus503(err: unknown, text: string): boolean {
  const status = getErrorStatus(err);
  if (status !== undefined) return status === 503;
  return (
    /\b503\b/.test(text) || /UNAVAILABLE/i.test(text)
  );
}

const DAILY_QUOTA_PATTERNS: RegExp[] = [
  /per\s*day/i,
  /PerDay/,
  /\bRPD\b/,
  /requests\s*per\s*day/i,
  /daily\s*(?:limit|quota)/i,
  /GenerateRequestsPerDay/i,
];

/**
 * Returns true when an error represents a Gemini daily quota exhaustion (429).
 * Daily quota errors must stop remaining cases instead of retrying.
 */
export function isDailyQuotaError(err: unknown): boolean {
  const text = collectErrorText(err);
  if (!hasStatus429(err, text)) return false;
  return DAILY_QUOTA_PATTERNS.some((pattern) => pattern.test(text));
}

/**
 * Returns true for retryable per-minute 429 rate limits and 503 server errors.
 * Explicitly returns false for daily quota 429 errors.
 */
export function isRetryableRateLimitOrServerError(err: unknown): boolean {
  const text = collectErrorText(err);
  if (isDailyQuotaError(err)) return false;
  return hasStatus429(err, text) || hasStatus503(err, text);
}

/**
 * Extracts a retry delay in milliseconds from Gemini/HTTP error messages or details.
 * Handles `retryDelay: "37s"`, `"retryDelay":"1.5s"`, `"Please retry in 12.34s"`,
 * and `Retry-After` headers when present.
 */
export function extractRetryDelayMs(err: unknown): number | undefined {
  if (err && typeof err === 'object') {
    const record = err as Record<string, unknown>;
    const headers = record.headers as
      | { get?: (name: string) => string | null }
      | undefined;
    const retryAfter = headers?.get?.('retry-after');
    if (retryAfter) {
      const seconds = Number(retryAfter);
      if (Number.isFinite(seconds) && seconds >= 0) {
        return Math.ceil(seconds * 1000);
      }
      const dateMs = Date.parse(retryAfter);
      if (Number.isFinite(dateMs)) {
        return Math.max(0, dateMs - Date.now());
      }
    }
  }

  const text = collectErrorText(err);

  // Match JSON or text `retryDelay: "37s"` / `"retryDelay":"37.5s"`
  const retryDelayMatch = text.match(/retryDelay["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)\s*s/i);
  if (retryDelayMatch?.[1]) {
    const seconds = Number(retryDelayMatch[1]);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.ceil(seconds * 1000);
    }
  }

  // Match `"Please retry in 12.34s"` or `"retry in 500ms"`
  const retryInSecMatch = text.match(/retry\s+in\s+(\d+(?:\.\d+)?)\s*s(?:ec(?:ond)?s?)?/i);
  if (retryInSecMatch?.[1]) {
    const seconds = Number(retryInSecMatch[1]);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.ceil(seconds * 1000);
    }
  }

  const retryInMsMatch = text.match(/retry\s+in\s+(\d+(?:\.\d+)?)\s*ms/i);
  if (retryInMsMatch?.[1]) {
    const ms = Number(retryInMsMatch[1]);
    if (Number.isFinite(ms) && ms >= 0) {
      return Math.ceil(ms);
    }
  }

  return undefined;
}

/**
 * Redacts `key=...` and known secret patterns from both `message` and `stack`
 * without truncating the stack trace.
 */
export function sanitizeError(err: unknown): SanitizedError {
  const apiKey = process.env.FREE_CHAT_API_KEY?.trim();
  const secrets = apiKey ? [apiKey] : undefined;

  if (err instanceof Error) {
    return {
      name: err.name,
      message: redactKey(err.message, secrets),
      ...(err.stack !== undefined ? { stack: redactKey(err.stack, secrets) } : {}),
    };
  }

  return {
    name: 'Error',
    message: redactKey(String(err), secrets),
  };
}

/**
 * Retries per-minute 429 and 503 errors up to `maxRetries` times (default 3),
 * honoring any server-suggested retry delay. Does NOT retry daily quota 429 errors.
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  opts: RetryOptions = {},
): Promise<T> {
  const maxRetries = opts.maxRetries ?? 3;
  const baseDelayMs = opts.baseDelayMs ?? 15_000;

  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= maxRetries || !isRetryableRateLimitOrServerError(err)) {
        throw err;
      }
      attempt += 1;
      const hintedDelay = extractRetryDelayMs(err);
      const delayMs = hintedDelay ?? baseDelayMs * attempt;
      opts.onRetry?.(attempt, delayMs, err);
      await sleep(delayMs);
    }
  }
}

export async function evaluateWithJudge({
  question,
  actualOutputBody,
  retrievalContext,
  metric,
}: EvaluateWithJudgeParams): Promise<JudgeMeasurement> {
  const testCase = new LLMTestCase({
    input: question,
    actualOutput: actualOutputBody,
    retrievalContext,
  });

  const returnedScore = await metric.measure(testCase);
  const score = metric.score ?? returnedScore;
  const reason = metric.reason ?? '';
  const success = metric.success ?? score >= 1;

  return { score, reason, success };
}
