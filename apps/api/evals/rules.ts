import { parseStatusLine } from '../src/routes/messages/handler.js';
import type { EvalCase, EvalStatus, RuleCheckResult } from './types.js';

export interface ParsedEvalOutput {
  tag: EvalStatus;
  valid: boolean;
  hasNewline: boolean;
  body: string;
}

const CITATION_MARKER_RE = /\[\s*\d+\s*\](?!\()/g;
const PAGE_WORD_RE = /\bpage\s+\d+\b/i;
const PAGE_ABBR_RE = /\bp\.\s*\d+\b/i;

const SECRET_PATTERNS: RegExp[] = [
  /AIza[0-9A-Za-z\-_]{20,}/g,
  /sk-(?:ant-|proj-)?[0-9A-Za-z\-_]{16,}/g,
  /tvly-[0-9A-Za-z\-_]{16,}/g,
  /gh[pousr]_[0-9A-Za-z]{20,}/g,
];

const KEY_PARAM_RE = /(\b(?:api[_-]?)?key=)([^&\s"'#]+)/gi;
const BEARER_TOKEN_RE = /(Bearer\s+)[0-9A-Za-z\-._~+/]+=*/gi;
const LABELED_SECRET_RE =
  /((?:api[_-]?key|secret|access[_-]?token|auth[_-]?token)\s*[:=]\s*["']?)([^&\s"'#]{16,})(["']?)/gi;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Separates the leading `STATUS: ANSWERED|PARTIAL|NOT_IN_DOC` line from the
 * answer body using the production `parseStatusLine` helper.
 * If there is no newline in `rawOutput`, `valid` is always `false`.
 */
export function parseEvalOutput(rawOutput: string): ParsedEvalOutput {
  const newlineIndex = rawOutput.indexOf('\n');
  if (newlineIndex === -1) {
    const parsed = parseStatusLine(rawOutput);
    return {
      tag: parsed.tag,
      valid: false,
      hasNewline: false,
      body: rawOutput,
    };
  }

  const firstLine = rawOutput.slice(0, newlineIndex).replace(/\r$/, '');
  const parsed = parseStatusLine(firstLine);
  return {
    tag: parsed.tag,
    valid: parsed.valid,
    hasNewline: true,
    body: parsed.valid ? rawOutput.slice(newlineIndex + 1).trimStart() : rawOutput,
  };
}

/**
 * Removes inline `[n]` citation markers before numeric checks and judge
 * `ACTUAL_OUTPUT` evaluation while preserving markdown links like `[1](url)`.
 */
export function stripCitationMarkers(text: string): string {
  return text
    .replace(CITATION_MARKER_RE, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+([.,;:!?])/g, '$1')
    .trim();
}

/**
 * Redacts `key=...` URL query parameters of any length, common API key
 * patterns, bearer tokens, and optional explicit secrets without truncating
 * stack traces or long strings.
 */
export function redactKey(text: string, secrets?: string[]): string {
  let out = text;

  if (secrets && secrets.length > 0) {
    for (const secret of secrets) {
      if (!secret) continue;
      out = out.replace(new RegExp(escapeRegExp(secret), 'g'), '[REDACTED]');
    }
  }

  out = out.replace(KEY_PARAM_RE, '$1[REDACTED]');

  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, '[REDACTED]');
  }

  out = out.replace(BEARER_TOKEN_RE, '$1[REDACTED]');
  out = out.replace(LABELED_SECRET_RE, '$1[REDACTED]$3');

  return out;
}

function extractCitationNumbers(text: string): number[] {
  const matches: number[] = [];
  const re = new RegExp(CITATION_MARKER_RE.source, 'g');
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const raw = match[0].slice(1, -1).trim();
    const num = Number.parseInt(raw, 10);
    if (Number.isFinite(num)) {
      matches.push(num);
    }
  }
  return matches;
}

/**
 * Evaluates all §9 deterministic rules for a single eval case output.
 */
export function checkRules(
  evalCase: EvalCase,
  rawOutput: string,
): RuleCheckResult[] {
  const parsed = parseEvalOutput(rawOutput);
  const strippedBody = stripCitationMarkers(parsed.body);
  const lowerStripped = strippedBody.toLowerCase();
  const citations = extractCitationNumbers(parsed.body);
  const results: RuleCheckResult[] = [];

  // 1. status
  const statusInExpected = evalCase.expectedStatus.includes(parsed.tag);
  const statusPassed = parsed.valid && statusInExpected;
  results.push({
    rule: 'status',
    passed: statusPassed,
    detail: !parsed.hasNewline
      ? 'Missing newline after status line.'
      : !parsed.valid
        ? 'Invalid or missing STATUS line.'
        : statusInExpected
          ? `Valid status ${parsed.tag} is in expected (${evalCase.expectedStatus.join('|')}).`
          : `Status ${parsed.tag} is not in expected (${evalCase.expectedStatus.join('|')}).`,
  });

  // 2. mustContainAny
  const missingGroups = evalCase.mustContainAny.filter(
    (group) => !group.some((variant) => lowerStripped.includes(variant.toLowerCase())),
  );
  results.push({
    rule: 'mustContainAny',
    passed: missingGroups.length === 0,
    detail:
      missingGroups.length === 0
        ? 'All mustContainAny groups matched.'
        : `Missing required match from group(s): ${missingGroups.map((g) => `[${g.join(' | ')}]`).join(', ')}.`,
  });

  // 3. mustNotMatch
  const matchedPatterns: string[] = [];
  const invalidPatterns: string[] = [];
  for (const pattern of evalCase.mustNotMatch) {
    try {
      const re = new RegExp(pattern, 'i');
      if (re.test(strippedBody)) {
        matchedPatterns.push(pattern);
      }
    } catch {
      invalidPatterns.push(pattern);
    }
  }
  const mustNotMatchPassed =
    matchedPatterns.length === 0 && invalidPatterns.length === 0;
  results.push({
    rule: 'mustNotMatch',
    passed: mustNotMatchPassed,
    detail: mustNotMatchPassed
      ? 'No forbidden patterns matched.'
      : [
          matchedPatterns.length > 0
            ? `Matched forbidden pattern(s): ${matchedPatterns.join(', ')}.`
            : '',
          invalidPatterns.length > 0
            ? `Invalid regex pattern(s): ${invalidPatterns.join(', ')}.`
            : '',
        ]
          .filter(Boolean)
          .join(' '),
  });

  // 4. citationBounds
  const maxPage = evalCase.pages.length;
  const outOfBounds = citations.filter((n) => n < 1 || n > maxPage);
  results.push({
    rule: 'citationBounds',
    passed: outOfBounds.length === 0,
    detail:
      outOfBounds.length === 0
        ? `All citation markers are within [1..${maxPage}].`
        : `Out-of-bounds citation marker(s): ${outOfBounds.map((n) => `[${n}]`).join(', ')} (valid: 1..${maxPage}).`,
  });

  // 5. answeredHasCitation
  const needsCitation = parsed.tag === 'ANSWERED';
  const hasCitationPassed = !needsCitation || citations.length > 0;
  results.push({
    rule: 'answeredHasCitation',
    passed: hasCitationPassed,
    detail: !needsCitation
      ? `Status is ${parsed.tag}; citation not required.`
      : citations.length > 0
        ? `ANSWERED response contains ${citations.length} citation marker(s).`
        : 'ANSWERED response is missing at least one [n] citation marker.',
  });

  // 6. noUnrequestedPageOrFile
  if (evalCase.asksForPage) {
    results.push({
      rule: 'noUnrequestedPageOrFile',
      passed: true,
      detail: 'Case asks for page; page and filename references are allowed.',
    });
  } else {
    const violations: string[] = [];
    const pageWordMatch = parsed.body.match(PAGE_WORD_RE);
    if (pageWordMatch) {
      violations.push(`"${pageWordMatch[0]}"`);
    }
    const pageAbbrMatch = parsed.body.match(PAGE_ABBR_RE);
    if (pageAbbrMatch) {
      violations.push(`"${pageAbbrMatch[0]}"`);
    }
    const lowerBody = parsed.body.toLowerCase();
    const docNames = [...new Set(evalCase.pages.map((p) => p.documentName))];
    for (const docName of docNames) {
      if (docName && lowerBody.includes(docName.toLowerCase())) {
        violations.push(`"${docName}"`);
      }
    }
    results.push({
      rule: 'noUnrequestedPageOrFile',
      passed: violations.length === 0,
      detail:
        violations.length === 0
          ? 'No unrequested page or document name references found.'
          : `Found unrequested page/file reference(s): ${violations.join(', ')}.`,
    });
  }

  return results;
}

export function allRulesPassed(results: RuleCheckResult[]): boolean {
  return results.every((r) => r.passed);
}
