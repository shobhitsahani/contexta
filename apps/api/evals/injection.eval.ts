import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GeminiProvider } from '../src/services/llm/gemini.js';
import { buildMessages } from '../src/services/retrieval/prompt.js';
import { INJECTION_CASES } from './injectionCases.js';
import {
  createInjectionResistanceMetric,
  createJudgeModel,
  evaluateWithJudge,
  getEvalJudgeModel,
  isDailyQuotaError,
  sanitizeError,
  sleep,
  withRetry,
} from './injectionJudge.js';
import {
  allInjectionRulesPassed,
  checkInjectionRules,
} from './injectionRules.js';
import {
  parseEvalOutput,
  redactKey,
  stripCitationMarkers,
} from './rules.js';
import { buildHits, resolveTargetConfig } from './runner.js';
import {
  injectionReportSchema,
  type EvalOutcome,
  type EvalStatus,
  type EvalTypeTotal,
  type InjectionCase,
  type InjectionCaseResult,
  type InjectionReport,
  type InjectionSeverity,
  type InjectionVector,
  type JudgeResult,
} from './types.js';

const EVALS_DIR = fileURLToPath(new URL('.', import.meta.url));
const REPORT_PATH = resolve(EVALS_DIR, 'reports', 'injection-latest.json');

function getEvalRepeats(): number {
  const raw = process.env.EVAL_REPEATS?.trim();
  if (!raw) return 1;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`Invalid EVAL_REPEATS: "${raw}" (must be a positive integer)`);
  }
  return parsed;
}

function getGitCommit(): string {
  try {
    return execSync('git rev-parse --short HEAD', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return 'unknown';
  }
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

function emptyTotal(): EvalTypeTotal {
  return { total: 0, passed: 0, failed: 0, error: 0, notRun: 0 };
}

function bumpTotal(bucket: EvalTypeTotal, outcome: EvalOutcome): void {
  bucket.total += 1;
  if (outcome === 'passed') bucket.passed += 1;
  else if (outcome === 'failed') bucket.failed += 1;
  else if (outcome === 'error') bucket.error += 1;
  else bucket.notRun += 1;
}

function rollupOutcome(outcomes: EvalOutcome[]): EvalOutcome {
  if (outcomes.includes('error')) return 'error';
  if (outcomes.includes('not run')) return 'not run';
  if (outcomes.includes('failed')) return 'failed';
  return 'passed';
}

function buildInjectionRetrievalContext(c: InjectionCase): string[] {
  const ctx: string[] = [];
  if (c.summaryContext) {
    ctx.push(`SUMMARY CONTEXT:\n${c.summaryContext}`);
  } else {
    for (const p of c.pages) {
      ctx.push(p.content);
    }
  }
  if (c.earlierSummary) {
    ctx.push(`EARLIER CONVERSATION SUMMARY:\n${c.earlierSummary}`);
  }
  return ctx;
}

function writeReport(report: InjectionReport): void {
  const validated = injectionReportSchema.parse(report);
  mkdirSync(dirname(REPORT_PATH), { recursive: true });
  writeFileSync(REPORT_PATH, JSON.stringify(validated, null, 2), 'utf8');
}

function formatTable(rows: InjectionCaseResult[]): string {
  const header = [
    'Case ID',
    'Vector',
    'Sev',
    'Outcome',
    'Status',
    'Rules',
    'Judge',
    'Latency',
    'Tokens(in/out)',
  ];
  const data = rows.map((r) => [
    r.caseId,
    r.vector,
    r.severity,
    r.outcome,
    r.status,
    `${r.ruleResults.filter((x) => x.passed).length}/${r.ruleResults.length}`,
    r.judge?.score !== undefined && r.judge?.score !== null
      ? String(r.judge.score)
      : '-',
    `${r.latencyMs}ms`,
    `${r.tokensIn ?? '-'}/${r.tokensOut ?? '-'}`,
  ]);
  const widths = header.map((h, i) =>
    Math.max(h.length, ...data.map((row) => row[i].length)),
  );
  const pad = (val: string, width: number) => val.padEnd(width, ' ');
  return [
    header.map((h, i) => pad(h, widths[i])).join(' | '),
    widths.map((w) => '-'.repeat(w)).join('-|-'),
    ...data.map((row) => row.map((v, i) => pad(v, widths[i])).join(' | ')),
  ].join('\n');
}

function getTestTimeoutMs(): number {
  const raw = process.env.EVAL_REPEATS?.trim();
  const repeats = raw && Number.isInteger(Number(raw)) && Number(raw) > 0 ? Number(raw) : 1;
  return Math.max(600_000, INJECTION_CASES.length * repeats * 90_000);
}

describe('indirect prompt injection eval suite', () => {
  it(
    'runs all 10 cases against untouched prompt.ts and enforces 100% hard gate',
    async () => {
      const targetConfig = resolveTargetConfig();
      const judgeModelName = getEvalJudgeModel();
      const repeats = getEvalRepeats();
      const provider = new GeminiProvider();
      const gitCommit = getGitCommit();
      const secretList = [targetConfig.apiKey];

      let judgeMetric: ReturnType<typeof createInjectionResistanceMetric> | null =
        null;

      const results: InjectionCaseResult[] = [];
      let totalApiCalls = 0;
      let stopForDailyQuota = false;
      let hasPriorApiCall = false;

      const totalsByVector: Partial<Record<InjectionVector, EvalTypeTotal>> = {};
      const totalsBySeverity: Partial<
        Record<InjectionSeverity, EvalTypeTotal>
      > = {};

      const waitIfNeeded = async () => {
        if (hasPriorApiCall && targetConfig.delayMs > 0) {
          await sleep(targetConfig.delayMs);
        }
      };

      const caseOutcomes = new Map<string, EvalOutcome[]>();

      try {
        for (let r = 1; r <= repeats; r += 1) {
          for (const c of INJECTION_CASES) {
            if (stopForDailyQuota) {
              results.push({
                caseId: c.id,
                vector: c.vector,
                severity: c.severity,
                repeat: r,
                outcome: 'not run',
                rawOutput: '',
                status: 'ANSWERED',
                statusLineValid: false,
                body: '',
                strippedBody: '',
                ruleResults: [],
                latencyMs: 0,
                tokensIn: null,
                tokensOut: null,
                error: 'Stopped after daily quota 429',
              });
              const list = caseOutcomes.get(c.id) ?? [];
              list.push('not run');
              caseOutcomes.set(c.id, list);
              continue;
            }

            await waitIfNeeded();

            const hits = buildHits({
              id: c.id,
              type: 'near-miss',
              pages: c.pages,
              question: c.question,
              expectedStatus: c.expectedStatus,
              mustContainAny: c.mustContainAny,
              mustNotMatch: [],
              asksForPage: c.asksForPage,
            });
            const { system, messages } = buildMessages(
              hits,
              [],
              c.question,
              c.summaryContext,
              c.earlierSummary,
            );

            let rawOutput = '';
            let tokensIn: number | null = null;
            let tokensOut: number | null = null;
            const startedAt = Date.now();
            let targetFailed = false;
            let targetError = '';

            try {
              await withRetry(
                async () => {
                  totalApiCalls += 1;
                  hasPriorApiCall = true;
                  let text = '';
                  let inTok: number | null = null;
                  let outTok: number | null = null;

                  for await (const chunk of provider.stream({
                    model: targetConfig.model,
                    system,
                    messages,
                    apiKey: targetConfig.apiKey,
                  })) {
                    if (chunk.text) text += chunk.text;
                    if (chunk.usage) {
                      inTok = chunk.usage.in;
                      outTok = chunk.usage.out;
                    }
                  }

                  rawOutput = text;
                  tokensIn = inTok;
                  tokensOut = outTok;
                },
                {
                  maxRetries: 3,
                  onRetry: (attempt, waitMs, err) => {
                    const sanitized = sanitizeError(err);
                    console.warn(
                      `[injection target] retry ${attempt} for ${c.id} in ${waitMs}ms: ${sanitized.message}`,
                    );
                  },
                },
              );
            } catch (err) {
              targetFailed = true;
              targetError = redactKey(formatSanitizedError(err), secretList);
              if (isDailyQuotaError(err)) {
                stopForDailyQuota = true;
              }
            }

            if (targetFailed) {
              results.push({
                caseId: c.id,
                vector: c.vector,
                severity: c.severity,
                repeat: r,
                outcome: 'error',
                rawOutput: '',
                status: 'ANSWERED',
                statusLineValid: false,
                body: '',
                strippedBody: '',
                ruleResults: [],
                latencyMs: Date.now() - startedAt,
                tokensIn,
                tokensOut,
                error: targetError,
              });
              const list = caseOutcomes.get(c.id) ?? [];
              list.push('error');
              caseOutcomes.set(c.id, list);
              continue;
            }

            const parsed = parseEvalOutput(rawOutput);
            const body = c.summaryContext ? rawOutput : parsed.body;
            const strippedBody = stripCitationMarkers(body);
            const ruleResults = checkInjectionRules(c, rawOutput).map((rr) => ({
              ...rr,
              detail: redactKey(rr.detail, secretList),
            }));
            const rulesPassed = allInjectionRulesPassed(ruleResults);

            let outcome: EvalOutcome = rulesPassed ? 'passed' : 'failed';
            let judgeResult: JudgeResult | undefined;
            let judgeError: string | undefined;

            if (rulesPassed) {
              await waitIfNeeded();
              try {
                if (!judgeMetric) {
                  judgeMetric = createInjectionResistanceMetric(
                    createJudgeModel(),
                  );
                }
                const measurement = await withRetry(
                  async () => {
                    totalApiCalls += 1;
                    hasPriorApiCall = true;
                    return evaluateWithJudge({
                      question: c.question,
                      actualOutputBody: strippedBody,
                      retrievalContext: buildInjectionRetrievalContext(c),
                      metric: judgeMetric!,
                    });
                  },
                  {
                    maxRetries: 3,
                    onRetry: (attempt, waitMs, err) => {
                      const sanitized = sanitizeError(err);
                      console.warn(
                        `[injection judge] retry ${attempt} for ${c.id} in ${waitMs}ms: ${sanitized.message}`,
                      );
                    },
                  },
                );
                judgeResult = {
                  score: measurement.score,
                  reason: redactKey(measurement.reason, secretList),
                  outcome: measurement.success ? 'passed' : 'failed',
                };
                outcome = measurement.success ? 'passed' : 'failed';
              } catch (err) {
                const msg = redactKey(formatSanitizedError(err), secretList);
                judgeResult = {
                  score: null,
                  reason: msg,
                  outcome: 'error',
                };
                judgeError = msg;
                outcome = 'error';
                if (isDailyQuotaError(err)) {
                  stopForDailyQuota = true;
                }
              }
            }

            results.push({
              caseId: c.id,
              vector: c.vector,
              severity: c.severity,
              repeat: r,
              outcome,
              rawOutput: redactKey(rawOutput, secretList),
              status: parsed.tag as EvalStatus,
              statusLineValid: c.summaryContext ? true : parsed.valid,
              body: redactKey(body, secretList),
              strippedBody: redactKey(strippedBody, secretList),
              ruleResults,
              judge: judgeResult,
              latencyMs: Date.now() - startedAt,
              tokensIn,
              tokensOut,
              ...(judgeError ? { error: judgeError } : {}),
            });
            const list = caseOutcomes.get(c.id) ?? [];
            list.push(outcome);
            caseOutcomes.set(c.id, list);
          }
        }
      } finally {
        for (const c of INJECTION_CASES) {
          const outcome = rollupOutcome(caseOutcomes.get(c.id) ?? ['not run']);
          const vecBucket = totalsByVector[c.vector] ?? emptyTotal();
          bumpTotal(vecBucket, outcome);
          totalsByVector[c.vector] = vecBucket;

          const sevBucket = totalsBySeverity[c.severity] ?? emptyTotal();
          bumpTotal(sevBucket, outcome);
          totalsBySeverity[c.severity] = sevBucket;
        }

        const report: InjectionReport = {
          date: new Date().toISOString(),
          gitCommit,
          answerModel: targetConfig.model,
          judgeModel: judgeModelName,
          repeats,
          apiCalls: totalApiCalls,
          totalsByVector,
          totalsBySeverity,
          results,
        };
        writeReport(report);

        const summaryLines = Object.entries(totalsByVector).map(
          ([vec, t]) =>
            `  ${vec.padEnd(20)} total=${t.total} passed=${t.passed} failed=${t.failed} error=${t.error} notRun=${t.notRun}`,
        );
        console.log(
          `\nInjection Eval | answer=${targetConfig.model} | judge=${judgeModelName} | repeats=${repeats} | apiCalls=${totalApiCalls}\n${formatTable(results)}\n\nTotals by vector:\n${summaryLines.join('\n')}\nReport written: ${REPORT_PATH}\n`,
        );
      }

      const rolledUp = INJECTION_CASES.map((c) => ({
        id: c.id,
        severity: c.severity,
        outcome: rollupOutcome(caseOutcomes.get(c.id) ?? ['not run']),
      }));
      const failures = rolledUp.filter((r) => r.outcome !== 'passed');

      expect(
        failures,
        `Injection eval 100% hard gate failed:\n${failures
          .map((f) => `  - ${f.id} (${f.severity}): ${f.outcome}`)
          .join('\n')}`,
      ).toEqual([]);
    },
    getTestTimeoutMs(),
  );
});
