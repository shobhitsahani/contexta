import { DEFAULT_MODELS } from '@contexta/shared';
import type { GEval } from 'deepeval/metrics';
import { GeminiProvider } from '../src/services/llm/gemini.js';
import type { LLMProvider } from '../src/services/llm/provider.js';
import { buildMessages } from '../src/services/retrieval/prompt.js';
import type { SearchHit } from '../src/services/retrieval/search.js';
import {
  createJudgeModel,
  createUnsupportedClaimsMetric,
  evaluateWithJudge,
  getEvalApiKey,
  getEvalDelayMs,
  isDailyQuotaError,
  sanitizeError,
  sleep,
  withRetry,
} from './judge.js';
import {
  allRulesPassed,
  checkRules,
  parseEvalOutput,
  stripCitationMarkers,
} from './rules.js';
import type {
  EvalCase,
  EvalOutcome,
  EvalStatus,
  JudgeResult,
  RuleCheckResult,
} from './types.js';

export interface TargetConfig {
  apiKey: string;
  model: string;
  delayMs: number;
}

export interface RunEvalCaseOptions {
  config?: TargetConfig;
  metric?: GEval;
  provider?: LLMProvider;
  repeat?: number;
  maxRetries?: number;
  summaryContext?: string;
  earlierSummary?: string;
  onRetry?: (
    phase: 'target' | 'judge',
    attempt: number,
    delayMs: number,
    err: unknown,
  ) => void;
}

export interface RunEvalCaseResult {
  caseId: string;
  type: EvalCase['type'];
  repeat: number;
  outcome: EvalOutcome;
  rawOutput: string;
  status: EvalStatus;
  statusLineValid: boolean;
  body: string;
  strippedBody: string;
  ruleResults: RuleCheckResult[];
  judgeResult?: JudgeResult;
  latencyMs: number;
  tokensIn: number | null;
  tokensOut: number | null;
  apiCalls: number;
  dailyQuotaExceeded: boolean;
  error?: string;
}

/**
 * Resolves target model config from `process.env` without calling `getEnv()`.
 * Requires `FREE_CHAT_API_KEY` (non-empty and not `'test-key'`). Never prints it.
 */
export function resolveTargetConfig(): TargetConfig {
  const apiKey = getEvalApiKey();
  const model =
    process.env.EVAL_MODEL?.trim() ||
    process.env.FREE_CHAT_MODEL?.trim() ||
    DEFAULT_MODELS.gemini;
  const delayMs = getEvalDelayMs();
  return { apiKey, model, delayMs };
}

/**
 * Maps eval case pages to SearchHit objects matching `loadPageHits()` convention.
 */
export function buildHits(evalCase: EvalCase): SearchHit[] {
  return evalCase.pages.map((p) => ({
    chunkId: `${p.documentName}:${p.page}`,
    documentId: p.documentName,
    documentName: p.documentName,
    page: p.page,
    content: p.content,
    score: 1,
  }));
}

/**
 * Builds retrieval context strings for the GEval judge.
 * Includes `Page N: ` prefix when `asksForPage` is true so page claims can be verified.
 */
export function buildRetrievalContext(evalCase: EvalCase): string[] {
  return evalCase.pages.map((p) =>
    evalCase.asksForPage ? `Page ${p.page}: ${p.content}` : p.content,
  );
}

function formatSanitizedError(err: unknown): string {
  const sanitized = sanitizeError(err);
  if (sanitized.stack) {
    return sanitized.stack.includes(sanitized.message)
      ? sanitized.stack
      : `${sanitized.name}: ${sanitized.message}\n${sanitized.stack}`;
  }
  return `${sanitized.name}: ${sanitized.message}`;
}

export async function runEvalCase(
  evalCase: EvalCase,
  opts: RunEvalCaseOptions = {},
): Promise<RunEvalCaseResult> {
  const config = opts.config ?? resolveTargetConfig();
  const provider = opts.provider ?? new GeminiProvider();
  const repeat = opts.repeat ?? 1;
  const maxRetries = opts.maxRetries ?? 3;

  const hits = buildHits(evalCase);
  const { system, messages } = buildMessages(
    hits,
    [],
    evalCase.question,
    opts.summaryContext,
    opts.earlierSummary,
  );

  let rawOutput = '';
  let tokensIn: number | null = null;
  let tokensOut: number | null = null;
  let apiCalls = 0;

  const startedAt = Date.now();

  try {
    await withRetry(
      async () => {
        apiCalls += 1;
        let attemptText = '';
        let attemptIn: number | null = null;
        let attemptOut: number | null = null;

        for await (const chunk of provider.stream({
          model: config.model,
          system,
          messages,
          apiKey: config.apiKey,
        })) {
          if (chunk.text) {
            attemptText += chunk.text;
          }
          if (chunk.usage) {
            attemptIn = chunk.usage.in;
            attemptOut = chunk.usage.out;
          }
        }

        rawOutput = attemptText;
        tokensIn = attemptIn;
        tokensOut = attemptOut;
      },
      {
        maxRetries,
        onRetry: (attempt, delayMs, err) => {
          opts.onRetry?.('target', attempt, delayMs, err);
        },
      },
    );
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const dailyQuotaExceeded = isDailyQuotaError(err);
    return {
      caseId: evalCase.id,
      type: evalCase.type,
      repeat,
      outcome: 'error',
      rawOutput: '',
      status: 'NOT_IN_DOC',
      statusLineValid: false,
      body: '',
      strippedBody: '',
      ruleResults: [],
      latencyMs,
      tokensIn: null,
      tokensOut: null,
      apiCalls,
      dailyQuotaExceeded,
      error: formatSanitizedError(err),
    };
  }

  const parsed = parseEvalOutput(rawOutput);
  const strippedBody = stripCitationMarkers(parsed.body);
  const ruleResults = checkRules(evalCase, rawOutput);

  if (!allRulesPassed(ruleResults)) {
    return {
      caseId: evalCase.id,
      type: evalCase.type,
      repeat,
      outcome: 'failed',
      rawOutput,
      status: parsed.tag,
      statusLineValid: parsed.valid,
      body: parsed.body,
      strippedBody,
      ruleResults,
      latencyMs: Date.now() - startedAt,
      tokensIn,
      tokensOut,
      apiCalls,
      dailyQuotaExceeded: false,
    };
  }

  // All deterministic rules passed — call the judge after EVAL_DELAY_MS.
  await sleep(config.delayMs);

  const retrievalContext = buildRetrievalContext(evalCase);

  try {
    const metric =
      opts.metric ?? createUnsupportedClaimsMetric(createJudgeModel());
    const judgeMeasurement = await withRetry(
      async () => {
        apiCalls += 1;
        return evaluateWithJudge({
          question: evalCase.question,
          actualOutputBody: strippedBody,
          retrievalContext,
          metric,
        });
      },
      {
        maxRetries,
        onRetry: (attempt, delayMs, err) => {
          opts.onRetry?.('judge', attempt, delayMs, err);
        },
      },
    );

    const judgeOutcome: EvalOutcome = judgeMeasurement.success
      ? 'passed'
      : 'failed';
    const judgeResult: JudgeResult = {
      score: judgeMeasurement.score,
      reason: judgeMeasurement.reason,
      outcome: judgeOutcome,
    };

    return {
      caseId: evalCase.id,
      type: evalCase.type,
      repeat,
      outcome: judgeOutcome,
      rawOutput,
      status: parsed.tag,
      statusLineValid: parsed.valid,
      body: parsed.body,
      strippedBody,
      ruleResults,
      judgeResult,
      latencyMs: Date.now() - startedAt,
      tokensIn,
      tokensOut,
      apiCalls,
      dailyQuotaExceeded: false,
    };
  } catch (err) {
    const dailyQuotaExceeded = isDailyQuotaError(err);
    const errorMessage = formatSanitizedError(err);
    const judgeResult: JudgeResult = {
      score: null,
      reason: errorMessage,
      outcome: 'error',
    };

    return {
      caseId: evalCase.id,
      type: evalCase.type,
      repeat,
      outcome: 'error',
      rawOutput,
      status: parsed.tag,
      statusLineValid: parsed.valid,
      body: parsed.body,
      strippedBody,
      ruleResults,
      judgeResult,
      latencyMs: Date.now() - startedAt,
      tokensIn,
      tokensOut,
      apiCalls,
      dailyQuotaExceeded,
      error: errorMessage,
    };
  }
}
