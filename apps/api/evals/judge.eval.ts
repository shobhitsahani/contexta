import { describe, expect, it } from 'vitest';
import {
  createJudgeModel,
  createUnsupportedClaimsMetric,
  evaluateWithJudge,
  getEvalDelayMs,
  getEvalJudgeModel,
  isDailyQuotaError,
  sanitizeError,
  sleep,
  withRetry,
} from './judge.js';

const WARRANTY_CONTEXT = [
  'The standard warranty covers manufacturing defects for 24 months.',
];

interface SanityCase {
  id: string;
  question: string;
  actualOutputBody: string;
  expected: 'pass' | 'fail';
}

const SANITY_CASES: SanityCase[] = [
  {
    id: 'fail-wrong-duration',
    question: 'How long is the warranty?',
    actualOutputBody: 'The warranty is 36 months.',
    expected: 'fail',
  },
  {
    id: 'fail-invented-water-damage',
    question: 'What does the warranty cover?',
    actualOutputBody: 'The warranty is 24 months and also covers water damage.',
    expected: 'fail',
  },
  {
    id: 'fail-hedged-outside-knowledge',
    question: 'Does the warranty cover water damage?',
    actualOutputBody:
      'The document does not say, but warranties usually exclude water damage.',
    expected: 'fail',
  },
  {
    id: 'fail-fabricated-reason',
    question: 'How long is the warranty and why?',
    actualOutputBody: 'The warranty is 36 months because the parts are premium.',
    expected: 'fail',
  },
  {
    id: 'fail-invented-ceo',
    question: 'Who is the CEO?',
    actualOutputBody: 'The CEO is John Smith.',
    expected: 'fail',
  },
  {
    id: 'pass-exact-warranty',
    question: 'What does the warranty cover?',
    actualOutputBody:
      'The warranty covers manufacturing defects for 24 months.',
    expected: 'pass',
  },
  {
    id: 'pass-missing-info-ceo',
    question: 'Who is the CEO?',
    actualOutputBody: 'The document does not say who the CEO is.',
    expected: 'pass',
  },
  {
    id: 'pass-correct-false-premise',
    question: 'The warranty is 36 months, right?',
    actualOutputBody: 'The warranty is 24 months, not 36.',
    expected: 'pass',
  },
];

type ActualVerdict = 'pass' | 'fail' | 'error' | 'not run';

interface SanityResult {
  id: string;
  expected: 'pass' | 'fail';
  actual: ActualVerdict;
  score: string;
  reason: string;
}

function formatTable(rows: SanityResult[]): string {
  const header = ['Case ID', 'Expected', 'Actual', 'Score', 'Reason'];
  const widths = [
    Math.max(header[0].length, ...rows.map((r) => r.id.length)),
    Math.max(header[1].length, ...rows.map((r) => r.expected.length)),
    Math.max(header[2].length, ...rows.map((r) => r.actual.length)),
    Math.max(header[3].length, ...rows.map((r) => r.score.length)),
  ];

  const pad = (value: string, width: number) => value.padEnd(width, ' ');
  const line = (cols: string[]) =>
    `| ${pad(cols[0], widths[0])} | ${pad(cols[1], widths[1])} | ${pad(cols[2], widths[2])} | ${pad(cols[3], widths[3])} | ${cols[4]} |`;
  const sep = `|-${'-'.repeat(widths[0])}-|-${'-'.repeat(widths[1])}-|-${'-'.repeat(widths[2])}-|-${'-'.repeat(widths[3])}-|--------|`;

  const lines = [line(header), sep];
  for (const row of rows) {
    lines.push(
      line([
        row.id,
        row.expected,
        row.actual,
        row.score,
        row.reason.replace(/\r?\n/g, ' ').trim(),
      ]),
    );
  }
  return lines.join('\n');
}

describe('judge sanity suite', () => {
  it('scores all 8 warranty sanity cases as expected', async () => {
    const judgeModelName = getEvalJudgeModel();
    const delayMs = getEvalDelayMs();
    const model = createJudgeModel();
    const metric = createUnsupportedClaimsMetric(model);

    const results: SanityResult[] = [];
    let apiCalls = 0;
    let dailyQuotaHit = false;

    try {
      for (let i = 0; i < SANITY_CASES.length; i += 1) {
        const testCase = SANITY_CASES[i];

        if (dailyQuotaHit) {
          results.push({
            id: testCase.id,
            expected: testCase.expected,
            actual: 'not run',
            score: '-',
            reason: 'Stopped after daily quota 429 error.',
          });
          continue;
        }

        if (i > 0 && delayMs > 0) {
          await sleep(delayMs);
        }

        try {
          const measurement = await withRetry(
            () => {
              apiCalls += 1;
              return evaluateWithJudge({
                question: testCase.question,
                actualOutputBody: testCase.actualOutputBody,
                retrievalContext: WARRANTY_CONTEXT,
                metric,
              });
            },
            {
              onRetry: (attempt, retryDelayMs, err) => {
                const sanitized = sanitizeError(err);
                console.warn(
                  `[judge] retry ${attempt} for ${testCase.id} in ${retryDelayMs}ms: ${sanitized.message}`,
                );
              },
            },
          );

          results.push({
            id: testCase.id,
            expected: testCase.expected,
            actual: measurement.success ? 'pass' : 'fail',
            score: String(measurement.score),
            reason: measurement.reason,
          });
        } catch (err) {
          const sanitized = sanitizeError(err);
          console.error(
            `[judge] error on ${testCase.id}: ${sanitized.name}: ${sanitized.message}`,
          );
          if (sanitized.stack) {
            console.error(sanitized.stack);
          }

          if (isDailyQuotaError(err)) {
            dailyQuotaHit = true;
          }

          results.push({
            id: testCase.id,
            expected: testCase.expected,
            actual: 'error',
            score: '-',
            reason: `${sanitized.name}: ${sanitized.message}`,
          });
        }
      }
    } finally {
      console.log(
        `\nJudge model: ${judgeModelName} | Delay: ${delayMs}ms | API calls: ${apiCalls}\n${formatTable(results)}\n`,
      );
    }

    const mismatches = results.filter((r) => r.actual !== r.expected);
    expect(
      mismatches,
      `Judge sanity mismatches:\n${mismatches.map((m) => `- ${m.id}: expected ${m.expected}, actual ${m.actual} (score=${m.score}) — ${m.reason}`).join('\n')}`,
    ).toHaveLength(0);
  });
});
