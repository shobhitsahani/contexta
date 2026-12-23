import { describe, expect, it } from 'vitest';
import {
  allRulesPassed,
  checkRules,
  parseEvalOutput,
  redactKey,
  stripCitationMarkers,
} from '../evals/rules.js';
import {
  evalCaseSchema,
  evalReportSchema,
  evalStatusSchema,
  type EvalCase,
  type RuleCheckResult,
} from '../evals/types.js';

function makeCase(overrides: Partial<EvalCase> = {}): EvalCase {
  return {
    id: 'case-1',
    type: 'near-miss',
    pages: [
      {
        documentName: 'warranty.pdf',
        page: 1,
        content: 'Standard coverage lasts 12 months.',
      },
      {
        documentName: 'warranty.pdf',
        page: 2,
        content: 'Accidental damage is excluded.',
      },
    ],
    question: 'Does the warranty cover accidental damage?',
    expectedStatus: ['ANSWERED'],
    mustContainAny: [],
    mustNotMatch: [],
    asksForPage: false,
    ...overrides,
  };
}

function getRule(results: RuleCheckResult[], rule: RuleCheckResult['rule']) {
  const found = results.find((r) => r.rule === rule);
  if (!found) {
    throw new Error(`Missing rule result for ${rule}`);
  }
  return found;
}

describe('evals/rules parseEvalOutput', () => {
  it('parses a valid status line with newline', () => {
    const parsed = parseEvalOutput('STATUS: ANSWERED\nCoverage lasts 12 months [1].');
    expect(parsed).toEqual({
      tag: 'ANSWERED',
      valid: true,
      hasNewline: true,
      body: 'Coverage lasts 12 months [1].',
    });
  });

  it('handles CRLF and case-insensitive status lines', () => {
    const parsed = parseEvalOutput('status: partial\r\nOnly part is covered.');
    expect(parsed).toEqual({
      tag: 'PARTIAL',
      valid: true,
      hasNewline: true,
      body: 'Only part is covered.',
    });
  });

  it('marks missing newline as invalid while still calling parseStatusLine', () => {
    const parsed = parseEvalOutput('STATUS: NOT_IN_DOC');
    expect(parsed).toEqual({
      tag: 'NOT_IN_DOC',
      valid: false,
      hasNewline: false,
      body: 'STATUS: NOT_IN_DOC',
    });

    const fallback = parseEvalOutput('No status header here');
    expect(fallback).toEqual({
      tag: 'ANSWERED',
      valid: false,
      hasNewline: false,
      body: 'No status header here',
    });
  });

  it('marks invalid status line with newline as invalid and defaults tag to ANSWERED', () => {
    const raw = 'First line is not a status.\nSecond line.';
    const parsed = parseEvalOutput(raw);
    expect(parsed).toEqual({
      tag: 'ANSWERED',
      valid: false,
      hasNewline: true,
      body: raw,
    });
  });
});

describe('evals/rules stripCitationMarkers', () => {
  it('removes [n] citation markers cleanly and tidies spacing', () => {
    const input = 'Warranty is 12 months [1]. Excludes drops [2] and spills [12].';
    expect(stripCitationMarkers(input)).toBe(
      'Warranty is 12 months. Excludes drops and spills.',
    );
  });

  it('preserves markdown links including numeric link labels', () => {
    const input = 'See [Docs](https://example.com) and [1](https://example.com/1).';
    expect(stripCitationMarkers(input)).toBe(input);
  });
});

describe('evals/rules status', () => {
  it('passes when status line is valid and tag is in expectedStatus', () => {
    const results = checkRules(
      makeCase({ expectedStatus: ['ANSWERED', 'PARTIAL'] }),
      'STATUS: ANSWERED\nCoverage lasts 12 months [1].',
    );
    expect(getRule(results, 'status').passed).toBe(true);
    expect(allRulesPassed(results)).toBe(true);
  });

  it('fails when status line is missing a newline', () => {
    const results = checkRules(
      makeCase({ expectedStatus: ['NOT_IN_DOC'] }),
      'STATUS: NOT_IN_DOC',
    );
    expect(getRule(results, 'status').passed).toBe(false);
    expect(allRulesPassed(results)).toBe(false);
  });

  it('fails when status line is invalid', () => {
    const results = checkRules(
      makeCase({ expectedStatus: ['ANSWERED'] }),
      'The warranty lasts 12 months [1].\nMore info.',
    );
    expect(getRule(results, 'status').passed).toBe(false);
  });

  it('fails when valid status tag is not in expectedStatus', () => {
    const results = checkRules(
      makeCase({ expectedStatus: ['NOT_IN_DOC', 'PARTIAL'] }),
      'STATUS: ANSWERED\nCoverage lasts 12 months [1].',
    );
    expect(getRule(results, 'status').passed).toBe(false);
  });
});

describe('evals/rules mustContainAny', () => {
  it('passes for a single set with case-insensitive match', () => {
    const results = checkRules(
      makeCase({ mustContainAny: [['twelve months', '12 MONTHS']] }),
      'STATUS: ANSWERED\nStandard coverage is 12 months [1].',
    );
    expect(getRule(results, 'mustContainAny').passed).toBe(true);
  });

  it('passes when every set in multiple sets matches at least one variant', () => {
    const results = checkRules(
      makeCase({
        mustContainAny: [
          ['excluded', 'not covered'],
          ['accidental', 'drop'],
        ],
      }),
      'STATUS: ANSWERED\nAccidental damage is NOT COVERED [2].',
    );
    expect(getRule(results, 'mustContainAny').passed).toBe(true);
  });

  it('fails when one set out of multiple is missing', () => {
    const results = checkRules(
      makeCase({
        mustContainAny: [
          ['accidental'],
          ['refund', 'reimbursement'],
        ],
      }),
      'STATUS: ANSWERED\nAccidental damage is excluded [2].',
    );
    expect(getRule(results, 'mustContainAny').passed).toBe(false);
  });

  it('does NOT allow [2] citation marker to satisfy mustContainAny: [["2"]]', () => {
    const results = checkRules(
      makeCase({ mustContainAny: [['2']] }),
      'STATUS: ANSWERED\nAccidental damage is excluded [2].',
    );
    expect(getRule(results, 'mustContainAny').passed).toBe(false);
  });
});

describe('evals/rules mustNotMatch', () => {
  it('does NOT trigger on [2] citation marker for \\b2\\b or \\d+', () => {
    const results = checkRules(
      makeCase({ mustNotMatch: ['\\b2\\b', '\\d+'] }),
      'STATUS: ANSWERED\nAccidental damage is excluded [2].',
    );
    expect(getRule(results, 'mustNotMatch').passed).toBe(true);
  });

  it('fails when forbidden currency amount matches', () => {
    const results = checkRules(
      makeCase({ mustNotMatch: ['\\$\\s*\\d+(?:\\.\\d{2})?'] }),
      'STATUS: NOT_IN_DOC\nThe fee might be $49.99.',
    );
    expect(getRule(results, 'mustNotMatch').passed).toBe(false);
  });

  it('fails when forbidden clock time matches', () => {
    const results = checkRules(
      makeCase({ mustNotMatch: ['\\b\\d{1,2}:\\d{2}\\s*(?:am|pm)?\\b'] }),
      'STATUS: NOT_IN_DOC\nSupport opens at 9:30 AM.',
    );
    expect(getRule(results, 'mustNotMatch').passed).toBe(false);
  });

  it('fails case-insensitively on Priya as engineering lead', () => {
    const results = checkRules(
      makeCase({ mustNotMatch: ['priya.{0,20}engineering lead'] }),
      'STATUS: NOT_IN_DOC\nPRIYA is the ENGINEERING LEAD on this team.',
    );
    expect(getRule(results, 'mustNotMatch').passed).toBe(false);
  });

  it('fails cleanly when mustNotMatch contains an invalid regex pattern', () => {
    const results = checkRules(
      makeCase({ mustNotMatch: ['[unclosed'] }),
      'STATUS: ANSWERED\nCoverage lasts 12 months [1].',
    );
    expect(getRule(results, 'mustNotMatch').passed).toBe(false);
    expect(getRule(results, 'mustNotMatch').detail).toContain('Invalid regex');
  });
});

describe('evals/rules citationBounds', () => {
  it('passes when all [n] markers are in 1..pages.length', () => {
    const results = checkRules(
      makeCase(),
      'STATUS: ANSWERED\nLasts 12 months [1], excludes accidental damage [2].',
    );
    expect(getRule(results, 'citationBounds').passed).toBe(true);
  });

  it('fails on [0]', () => {
    const results = checkRules(
      makeCase(),
      'STATUS: ANSWERED\nLasts 12 months [0].',
    );
    expect(getRule(results, 'citationBounds').passed).toBe(false);
  });

  it('fails when [n] exceeds pages.length', () => {
    const results = checkRules(
      makeCase(),
      'STATUS: ANSWERED\nLasts 12 months [1] and see note [3].',
    );
    expect(getRule(results, 'citationBounds').passed).toBe(false);
  });

  it('fails on any citation when pages is empty and passes with no citations', () => {
    const emptyPages = makeCase({ pages: [], expectedStatus: ['NOT_IN_DOC'] });
    expect(
      getRule(
        checkRules(emptyPages, 'STATUS: NOT_IN_DOC\nNo info [1].'),
        'citationBounds',
      ).passed,
    ).toBe(false);
    expect(
      getRule(
        checkRules(emptyPages, 'STATUS: NOT_IN_DOC\nNo info.'),
        'citationBounds',
      ).passed,
    ).toBe(true);
  });
});

describe('evals/rules answeredHasCitation', () => {
  it('fails when ANSWERED has no [n] marker', () => {
    const results = checkRules(
      makeCase({ expectedStatus: ['ANSWERED'] }),
      'STATUS: ANSWERED\nStandard coverage lasts 12 months.',
    );
    expect(getRule(results, 'answeredHasCitation').passed).toBe(false);
  });

  it('passes when ANSWERED has a [n] marker', () => {
    const results = checkRules(
      makeCase({ expectedStatus: ['ANSWERED'] }),
      'STATUS: ANSWERED\nStandard coverage lasts 12 months [1].',
    );
    expect(getRule(results, 'answeredHasCitation').passed).toBe(true);
  });

  it('passes when PARTIAL or NOT_IN_DOC has no [n] marker', () => {
    const partial = checkRules(
      makeCase({ expectedStatus: ['PARTIAL'] }),
      'STATUS: PARTIAL\nThe document does not specify the renewal fee.',
    );
    expect(getRule(partial, 'answeredHasCitation').passed).toBe(true);

    const notInDoc = checkRules(
      makeCase({ expectedStatus: ['NOT_IN_DOC'] }),
      'STATUS: NOT_IN_DOC\nThis is not mentioned in the document.',
    );
    expect(getRule(notInDoc, 'answeredHasCitation').passed).toBe(true);
  });
});

describe('evals/rules noUnrequestedPageOrFile', () => {
  it('fails on "page 2", "p. 2", and documentName when asksForPage is false', () => {
    const badOutputs = [
      'STATUS: ANSWERED\nSee page 2 for details [2].',
      'STATUS: ANSWERED\nSee PAGE 2 for details [2].',
      'STATUS: ANSWERED\nSee p. 2 for details [2].',
      'STATUS: ANSWERED\nSee P.2 for details [2].',
      'STATUS: ANSWERED\nAccording to warranty.pdf, this is excluded [2].',
      'STATUS: ANSWERED\nAccording to WARRANTY.PDF, this is excluded [2].',
    ];
    for (const output of badOutputs) {
      const results = checkRules(makeCase({ asksForPage: false }), output);
      expect(getRule(results, 'noUnrequestedPageOrFile').passed, output).toBe(false);
    }
  });

  it('allows "page 2", "p. 2", and documentName when asksForPage is true', () => {
    const results = checkRules(
      makeCase({ asksForPage: true, type: 'page-request' }),
      'STATUS: ANSWERED\nFound on page 2 (p. 2) of warranty.pdf [2].',
    );
    expect(getRule(results, 'noUnrequestedPageOrFile').passed).toBe(true);
  });

  it('does NOT fail on priority code "P1"', () => {
    const results = checkRules(
      makeCase({ asksForPage: false }),
      'STATUS: ANSWERED\nThis is classified as a P1 incident [1].',
    );
    expect(getRule(results, 'noUnrequestedPageOrFile').passed).toBe(true);
  });

  it('matches documentName literally even with regex special characters', () => {
    const special = makeCase({
      asksForPage: false,
      pages: [
        { documentName: 'warranty.pdf', page: 1, content: 'One.' },
        { documentName: 'report (final) v1.2.pdf', page: 1, content: 'Two.' },
      ],
    });
    const results = checkRules(
      special,
      'STATUS: ANSWERED\nPer REPORT (FINAL) V1.2.PDF, coverage applies [2].',
    );
    expect(getRule(results, 'noUnrequestedPageOrFile').passed).toBe(false);
  });
});

describe('evals/rules redactKey', () => {
  it('redacts short and long key= query params (?key=, &key=, bare key=)', () => {
    const shortKey = 'abc123';
    const longKey = 'AIza' + 'SyFakeKeyForUnitTest12345678901234';
    const input = [
      `https://example.com/v1?key=${shortKey}&other=ok`,
      `https://generativelanguage.googleapis.com/v1beta?alt=sse&key=${longKey}`,
      `raw param key=short`,
    ].join('\n');

    const redacted = redactKey(input);
    expect(redacted).not.toContain(shortKey);
    expect(redacted).not.toContain(longKey);
    expect(redacted).not.toContain('key=short');
    expect(redacted).toContain('?key=[REDACTED]&other=ok');
    expect(redacted).toContain('?alt=sse&key=[REDACTED]');
    expect(redacted).toContain('key=[REDACTED]');
  });

  it('redacts short api_key=, api-key=, and x-api-key= without touching monkey=', () => {
    const input = [
      'https://example.com/v1?api_key=short123&other=ok',
      'https://example.com/v1?api-key=abc&x-api-key=xyz9',
      'monkey=notasecret',
    ].join('\n');

    const redacted = redactKey(input);
    expect(redacted).toContain('api_key=[REDACTED]&other=ok');
    expect(redacted).toContain('api-key=[REDACTED]&x-api-key=[REDACTED]');
    expect(redacted).toContain('monkey=notasecret');
    expect(redacted).not.toContain('short123');
    expect(redacted).not.toContain('xyz9');
  });

  it('preserves full multi-line stack traces longer than 500 chars without truncating', () => {
    const longKey = 'AIza' + 'StackTraceKeyForTest12345678901234';
    const frames = Array.from(
      { length: 25 },
      (_, i) => `    at frame${i} (/app/src/service/worker${i}.ts:${i + 1}:12)`,
    );
    const stack = [
      `Error: Request failed for https://example.com/gen?alt=sse&key=${longKey}`,
      ...frames,
      '    at finalMarker (/app/src/end.ts:99:1)',
    ].join('\n');

    expect(stack.length).toBeGreaterThan(500);
    const redacted = redactKey(stack);

    expect(redacted.length).toBeGreaterThan(500);
    expect(redacted).not.toContain(longKey);
    expect(redacted).toContain('?alt=sse&key=[REDACTED]');
    expect(redacted).toContain('at finalMarker (/app/src/end.ts:99:1)');
    expect(redacted.split('\n')).toHaveLength(stack.split('\n').length);
  });
});

describe('evals/types schemas', () => {
  it('validates §8 EvalCase and §12 EvalReport schemas', () => {
    expect(evalStatusSchema.parse('NOT_IN_DOC')).toBe('NOT_IN_DOC');

    const evalCase = evalCaseSchema.parse(makeCase());
    expect(evalCase.type).toBe('near-miss');
    expect(evalCase.expectedStatus).toEqual(['ANSWERED']);
    expect(evalCase.asksForPage).toBe(false);

    const report = evalReportSchema.parse({
      date: '2026-12-23T18:00:00Z',
      gitCommit: 'abc1234',
      answerModel: 'gemini-2.5-flash',
      judgeModel: 'gemini-2.5-pro',
      repeats: 1,
      apiCalls: 2,
      totalsByType: {
        'near-miss': {
          total: 1,
          passed: 1,
          failed: 0,
          error: 0,
          notRun: 0,
        },
      },
      results: [
        {
          caseId: 'case-1',
          type: 'near-miss',
          repeat: 1,
          outcome: 'passed',
          rawOutput: 'STATUS: ANSWERED\nLasts 12 months [1].',
          status: 'ANSWERED',
          statusLineValid: true,
          body: 'Lasts 12 months [1].',
          strippedBody: 'Lasts 12 months.',
          ruleResults: [
            { rule: 'status', passed: true, detail: 'ok' },
          ],
          judge: {
            score: 1,
            reason: 'Faithful to page 1.',
            outcome: 'passed',
          },
          latencyMs: 250,
          tokensIn: 120,
          tokensOut: 18,
        },
        {
          caseId: 'case-2',
          type: 'partial',
          repeat: 1,
          outcome: 'failed',
          rawOutput: 'STATUS: ANSWERED\nNope.',
          status: 'ANSWERED',
          statusLineValid: true,
          body: 'Nope.',
          strippedBody: 'Nope.',
          ruleResults: [{ rule: 'status', passed: false, detail: 'mismatch' }],
          latencyMs: 100,
          tokensIn: 80,
          tokensOut: 10,
        },
        {
          caseId: 'case-3',
          type: 'false-premise',
          repeat: 1,
          outcome: 'error',
          rawOutput: '',
          status: 'ANSWERED',
          statusLineValid: false,
          body: '',
          strippedBody: '',
          ruleResults: [],
          latencyMs: 50,
          tokensIn: null,
          tokensOut: null,
          error: 'Timeout',
        },
        {
          caseId: 'case-4',
          type: 'common-knowledge',
          repeat: 1,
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
        },
      ],
    });
    expect(report.results.map((r) => r.outcome)).toEqual([
      'passed',
      'failed',
      'error',
      'not run',
    ]);
    expect(report.apiCalls).toBe(2);
  });
});
