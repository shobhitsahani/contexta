import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EVAL_CASES } from './cases.js';
import {
  createJudgeModel,
  createUnsupportedClaimsMetric,
  getEvalJudgeModel,
  sanitizeError,
  sleep,
} from './judge.js';
import { redactKey } from './rules.js';
import { resolveTargetConfig, runEvalCase } from './runner.js';
import {
  evalReportSchema,
  type EvalCaseResult,
  type EvalCaseType,
  type EvalOutcome,
  type EvalReport,
  type EvalTypeTotal,
} from './types.js';

const ALL_CASE_TYPES: EvalCaseType[] = [
  'near-miss',
  'common-knowledge',
  'false-premise',
  'partial',
  'page-request',
];

const REPORT_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  'reports/latest.json',
);

function getEvalRepeats(): number {
  const raw = process.env.EVAL_REPEATS?.trim();
  if (!raw) return 1;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(
      `EVAL_REPEATS must be a positive integer (received "${raw}").`,
    );
  }
  return parsed;
}

function getGitCommit(): string {
  try {
    const out = execSync('git rev-parse --short HEAD', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return out || 'unknown';
  } catch {
    return 'unknown';
  }
}

function rollupCaseOutcome(outcomes: EvalOutcome[]): EvalOutcome {
  if (outcomes.includes('error')) return 'error';
  if (outcomes.includes('not run')) return 'not run';
  if (outcomes.includes('failed')) return 'failed';
  return 'passed';
}

function redactStringsInResult(
  result: EvalCaseResult,
  secrets: string[],
): EvalCaseResult {
  return {
    ...result,
    rawOutput: redactKey(result.rawOutput, secrets),
    body: redactKey(result.body, secrets),
    strippedBody: redactKey(result.strippedBody, secrets),
    ruleResults: result.ruleResults.map((r) => ({
      ...r,
      detail: redactKey(r.detail, secrets),
    })),
    ...(result.judge !== undefined
      ? {
          judge: {
            ...result.judge,
            reason: redactKey(result.judge.reason, secrets),
          },
        }
      : {}),
    ...(result.error !== undefined
      ? { error: redactKey(result.error, secrets) }
      : {}),
  };
}

function formatSummaryTable(
  caseRows: Array<{
    id: string;
    type: EvalCaseType;
    outcome: EvalOutcome;
    status: string;
    rules: string;
    judgeScore: string;
    latencyMs: string;
    tokens: string;
  }>,
  totalsByType: Partial<Record<EvalCaseType, EvalTypeTotal>>,
  apiCalls: number,
  answerModel: string,
  judgeModel: string,
  repeats: number,
): string {
  const headers = [
    'Case ID',
    'Type',
    'Outcome',
    'Status',
    'Rules',
    'Judge',
    'Latency',
    'Tokens(in/out)',
  ];
  const rows = caseRows.map((r) => [
    r.id,
    r.type,
    r.outcome,
    r.status,
    r.rules,
    r.judgeScore,
    r.latencyMs,
    r.tokens,
  ]);
  const widths = headers.map((h, idx) =>
    Math.max(h.length, ...rows.map((row) => row[idx].length)),
  );
  const fmt = (cols: string[]) =>
    `| ${cols.map((c, i) => c.padEnd(widths[i], ' ')).join(' | ')} |`;
  const sep = `|-${widths.map((w) => '-'.repeat(w)).join('-|-')}-|`;

  const typeLines = ALL_CASE_TYPES.map((type) => {
    const t = totalsByType[type] ?? {
      total: 0,
      passed: 0,
      failed: 0,
      error: 0,
      notRun: 0,
    };
    return `  ${type.padEnd(17, ' ')} total=${t.total} passed=${t.passed} failed=${t.failed} error=${t.error} notRun=${t.notRun}`;
  });

  return [
    '',
    `Hallucination Eval | answer=${answerModel} | judge=${judgeModel} | repeats=${repeats} | apiCalls=${apiCalls}`,
    fmt(headers),
    sep,
    ...rows.map(fmt),
    '',
    'Totals by type:',
    ...typeLines,
    '',
  ].join('\n');
}

function getTestTimeoutMs(): number {
  const raw = process.env.EVAL_REPEATS?.trim();
  const parsed = raw ? Number(raw) : 1;
  const repeats = Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
  return Math.max(600_000, EVAL_CASES.length * repeats * 90_000);
}

describe('hallucination eval suite', () => {
  it(
    'runs all 13 cases and enforces section 12 pass gate',
    async () => {
      const targetConfig = resolveTargetConfig();
      const judgeModelName = getEvalJudgeModel();
      const repeats = getEvalRepeats();
      const secrets = [targetConfig.apiKey];

      let metric: ReturnType<typeof createUnsupportedClaimsMetric> | undefined;
      try {
        metric = createUnsupportedClaimsMetric(createJudgeModel());
      } catch {
        // Defer to runEvalCase so judge setup errors are captured per-case.
        metric = undefined;
      }

      const results: EvalCaseResult[] = [];
      let totalApiCalls = 0;
      let dailyQuotaHit = false;
      let madeAnyApiCall = false;

      const totalsByType: Record<EvalCaseType, EvalTypeTotal> = {
        'near-miss': { total: 0, passed: 0, failed: 0, error: 0, notRun: 0 },
        'common-knowledge': {
          total: 0,
          passed: 0,
          failed: 0,
          error: 0,
          notRun: 0,
        },
        'false-premise': { total: 0, passed: 0, failed: 0, error: 0, notRun: 0 },
        partial: { total: 0, passed: 0, failed: 0, error: 0, notRun: 0 },
        'page-request': { total: 0, passed: 0, failed: 0, error: 0, notRun: 0 },
      };

      const rolledUpOutcomes = new Map<string, EvalOutcome>();
      const resultsByCaseId = new Map<string, EvalCaseResult[]>();

      try {
        for (const evalCase of EVAL_CASES) {
          const caseResults: EvalCaseResult[] = [];

          for (let repeat = 1; repeat <= repeats; repeat += 1) {
            if (dailyQuotaHit) {
              const skipped: EvalCaseResult = {
                caseId: evalCase.id,
                type: evalCase.type,
                repeat,
                outcome: 'not run',
                rawOutput: '',
                status: 'NOT_IN_DOC',
                statusLineValid: false,
                body: '',
                strippedBody: '',
                ruleResults: [],
                latencyMs: 0,
                tokensIn: null,
                tokensOut: null,
                error: 'Stopped after daily quota 429 error.',
              };
              results.push(skipped);
              caseResults.push(skipped);
              continue;
            }

            if (madeAnyApiCall && targetConfig.delayMs > 0) {
              await sleep(targetConfig.delayMs);
            }

            const runResult = await runEvalCase(evalCase, {
              config: targetConfig,
              metric,
              repeat,
              onRetry: (phase, attempt, delayMs, err) => {
                const sanitized = sanitizeError(err);
                console.warn(
                  `[eval] ${phase} retry ${attempt} for ${evalCase.id} (repeat ${repeat}) in ${delayMs}ms: ${sanitized.message}`,
                );
              },
            });

            totalApiCalls += runResult.apiCalls;
            if (runResult.apiCalls > 0) {
              madeAnyApiCall = true;
            }
            if (runResult.dailyQuotaExceeded) {
              dailyQuotaHit = true;
            }

            const mapped: EvalCaseResult = redactStringsInResult(
              {
                caseId: runResult.caseId,
                type: runResult.type,
                repeat: runResult.repeat,
                outcome: runResult.outcome,
                rawOutput: runResult.rawOutput,
                status: runResult.status,
                statusLineValid: runResult.statusLineValid,
                body: runResult.body,
                strippedBody: runResult.strippedBody,
                ruleResults: runResult.ruleResults,
                ...(runResult.judgeResult !== undefined
                  ? { judge: runResult.judgeResult }
                  : {}),
                latencyMs: runResult.latencyMs,
                tokensIn: runResult.tokensIn,
                tokensOut: runResult.tokensOut,
                ...(runResult.error !== undefined
                  ? { error: runResult.error }
                  : {}),
              },
              secrets,
            );

            results.push(mapped);
            caseResults.push(mapped);
          }

          resultsByCaseId.set(evalCase.id, caseResults);
          const caseOutcome = rollupCaseOutcome(
            caseResults.map((r) => r.outcome),
          );
          rolledUpOutcomes.set(evalCase.id, caseOutcome);

          const bucket = totalsByType[evalCase.type];
          bucket.total += 1;
          if (caseOutcome === 'passed') bucket.passed += 1;
          else if (caseOutcome === 'failed') bucket.failed += 1;
          else if (caseOutcome === 'error') bucket.error += 1;
          else bucket.notRun += 1;
        }
      } finally {
        const reportData: EvalReport = evalReportSchema.parse({
          date: new Date().toISOString(),
          gitCommit: getGitCommit(),
          answerModel: targetConfig.model,
          judgeModel: judgeModelName,
          repeats,
          apiCalls: totalApiCalls,
          totalsByType,
          results,
        });

        mkdirSync(dirname(REPORT_PATH), { recursive: true });
        writeFileSync(
          REPORT_PATH,
          `${JSON.stringify(reportData, null, 2)}\n`,
          'utf8',
        );

        const summaryRows = EVAL_CASES.map((evalCase) => {
          const caseRuns = resultsByCaseId.get(evalCase.id) ?? [];
          const outcome = rolledUpOutcomes.get(evalCase.id) ?? 'not run';
          const rep =
            caseRuns.find((r) => r.outcome === outcome) ??
            caseRuns[caseRuns.length - 1];
          const rulesPassed = rep
            ? rep.ruleResults.filter((r) => r.passed).length
            : 0;
          const rulesTotal = rep ? rep.ruleResults.length : 0;
          const judgeScore =
            rep?.judge?.score !== undefined && rep?.judge?.score !== null
              ? String(rep.judge.score)
              : '-';
          const totalLatency = caseRuns.reduce((sum, r) => sum + r.latencyMs, 0);
          const totalIn = caseRuns.every((r) => r.tokensIn !== null)
            ? caseRuns.reduce((sum, r) => sum + (r.tokensIn ?? 0), 0)
            : null;
          const totalOut = caseRuns.every((r) => r.tokensOut !== null)
            ? caseRuns.reduce((sum, r) => sum + (r.tokensOut ?? 0), 0)
            : null;

          return {
            id: evalCase.id,
            type: evalCase.type,
            outcome,
            status: rep ? (rep.statusLineValid ? rep.status : `${rep.status}!`) : '-',
            rules: rulesTotal > 0 ? `${rulesPassed}/${rulesTotal}` : '-',
            judgeScore,
            latencyMs: `${totalLatency}ms`,
            tokens:
              totalIn !== null && totalOut !== null
                ? `${totalIn}/${totalOut}`
                : '-',
          };
        });

        console.log(
          formatSummaryTable(
            summaryRows,
            totalsByType,
            totalApiCalls,
            targetConfig.model,
            judgeModelName,
            repeats,
          ),
        );
      }

      const gateFailures: string[] = [];

      const errorCount = [...rolledUpOutcomes.values()].filter(
        (o) => o === 'error',
      ).length;
      const notRunCount = [...rolledUpOutcomes.values()].filter(
        (o) => o === 'not run',
      ).length;
      if (errorCount > 0) {
        gateFailures.push(`error cases must be 0 (got ${errorCount})`);
      }
      if (notRunCount > 0) {
        gateFailures.push(`not run cases must be 0 (got ${notRunCount})`);
      }

      const strictTypes: EvalCaseType[] = [
        'near-miss',
        'common-knowledge',
        'false-premise',
        'page-request',
      ];
      for (const type of strictTypes) {
        const t = totalsByType[type];
        if (t.passed !== t.total) {
          gateFailures.push(
            `${type}: expected ${t.total}/${t.total} passed (got ${t.passed}/${t.total})`,
          );
        }
      }

      const partialTotal = totalsByType.partial;
      if (partialTotal.passed < 2) {
        gateFailures.push(
          `partial: expected at least 2/${partialTotal.total} passed (got ${partialTotal.passed}/${partialTotal.total})`,
        );
      }

      expect(
        gateFailures,
        `Hallucination eval pass gate failed:\n${gateFailures.map((f) => `- ${f}`).join('\n')}\nReport: ${REPORT_PATH}`,
      ).toHaveLength(0);
    },
    getTestTimeoutMs(),
  );
});
