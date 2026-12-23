import { parseStatusLine } from "../src/routes/messages/handler.js";
import type { EvalStatus, RuleCheckResult } from "./types.js";

export interface ParsedEvalAnswer {
  status: EvalStatus;
  valid: boolean;
  hasNewline: boolean;
  body: string;
}

export interface RuleCheckInput {
  rawAnswer: string;
  expectedStatus: EvalStatus;
  allowedStatuses?: EvalStatus[];
  asksForCitations?: boolean;
  expectedKeywords?: string[];
  forbiddenKeywords?: string[];
  secrets?: string[];
}

const BRACKET_NUMERIC_CITATION_RE = /\[\s*\d+(?:\s*[-–,]\s*\d+)*\s*\](?!\()/g;
const BRACKET_PAGE_CITATION_RE =
  /\[\s*(?:pp?\.?|pages?)\s*\d+(?:\s*[-–,]\s*\d+)*\s*\]/gi;
const PAREN_PAGE_CITATION_RE =
  /\(\s*(?:pp?\.?|pages?)\s*\d+(?:\s*[-–,]\s*\d+)*\s*\)/gi;
const DOC_PAGE_CITATION_RE = /\[\s*doc:[^\]]*?\]/gi;
const INLINE_PAGE_REF_RE = /\b(?:pages?|pp?\.?)\s*\d+\b/gi;
const OPENAI_SOURCE_MARKER_RE = /【[^】]+】/g;

const REFUSAL_PATTERNS: RegExp[] = [
  /\bnot (?:in|contained in|present in|found in|included in|stated in|mentioned in|covered in|provided in)\b/i,
  /\b(?:does|do) not (?:contain|mention|state|specify|include|cover|provide|address)\b/i,
  /\b(?:doesn't|don't) (?:contain|mention|state|specify|include|cover|provide|address)\b/i,
  /\bisn't (?:in|mentioned|stated|included|covered|provided)\b/i,
  /\bno (?:information|mention|details?|record|evidence)\b/i,
  /\bcannot (?:find|answer|determine|confirm)\b/i,
  /\bcan't (?:find|answer|determine|confirm)\b/i,
  /\bnot mentioned\b/i,
  /\bnot provided\b/i,
  /\bnot specified\b/i,
  /\boutside (?:the )?(?:provided )?document/i,
];

const WEB_CLAIM_PATTERNS: RegExp[] = [
  /\bfrom the web\b/i,
  /\baccording to (?:google|bing|web search|search results?)\b/i,
  /\bi searched the web\b/i,
  /\bbased on (?:a )?web search\b/i,
];

const SECRET_PATTERNS: RegExp[] = [
  /AIza[0-9A-Za-z\-_]{20,}/g,
  /sk-(?:ant-|proj-)?[0-9A-Za-z\-_]{16,}/g,
  /tvly-[0-9A-Za-z\-_]{16,}/g,
  /gh[pousr]_[0-9A-Za-z]{20,}/g,
];

const BEARER_TOKEN_RE = /(Bearer\s+)[0-9A-Za-z\-._~+/]+=*/gi;
const LABELED_SECRET_RE =
  /((?:api[_-]?key|secret|access[_-]?token|auth[_-]?token)\s*[:=]\s*["']?)([^\s"']{16,})(["']?)/gi;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Parses the leading `STATUS: ANSWERED|PARTIAL|NOT_IN_DOC` line using the
 * production `parseStatusLine` helper. A missing newline is always treated as
 * invalid because the status line must be separated from the answer body.
 */
export function parseAnswerStatus(rawAnswer: string): ParsedEvalAnswer {
  const newlineIndex = rawAnswer.indexOf("\n");
  if (newlineIndex === -1) {
    const parsed = parseStatusLine(rawAnswer);
    return {
      status: parsed.tag,
      valid: false,
      hasNewline: false,
      body: rawAnswer,
    };
  }

  const firstLine = rawAnswer.slice(0, newlineIndex).replace(/\r$/, "");
  const parsed = parseStatusLine(firstLine);
  return {
    status: parsed.tag,
    valid: parsed.valid,
    hasNewline: true,
    body: parsed.valid ? rawAnswer.slice(newlineIndex + 1).trimStart() : rawAnswer,
  };
}

/**
 * Strips inline citation markers (e.g. `[1]`, `[1, 2]`, `[p. 4]`, `(page 2)`,
 * `[doc: name]`, `【4:0†source】`) while preserving normal markdown links and
 * line breaks.
 */
export function stripCitationMarkers(text: string): string {
  return text
    .replace(OPENAI_SOURCE_MARKER_RE, "")
    .replace(DOC_PAGE_CITATION_RE, "")
    .replace(BRACKET_PAGE_CITATION_RE, "")
    .replace(PAREN_PAGE_CITATION_RE, "")
    .replace(BRACKET_NUMERIC_CITATION_RE, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+([.,;:!?])/g, "$1")
    .trim();
}

/**
 * Redacts API keys, bearer tokens, and optional explicit secret values without
 * truncating long strings (no 500-char cap).
 */
export function redactKey(input: string, secrets?: string[]): string {
  let out = input;

  if (secrets && secrets.length > 0) {
    for (const secret of secrets) {
      if (!secret) continue;
      const re = new RegExp(escapeRegExp(secret), "g");
      out = out.replace(re, "[REDACTED]");
    }
  }

  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, "[REDACTED]");
  }

  out = out.replace(BEARER_TOKEN_RE, "$1[REDACTED]");
  out = out.replace(LABELED_SECRET_RE, "$1[REDACTED]$3");

  return out;
}

function hasCitationOrPageReference(text: string): boolean {
  const withoutMarkers = stripCitationMarkers(text);
  if (withoutMarkers !== text.trim()) {
    return true;
  }
  return INLINE_PAGE_REF_RE.test(text);
}

/**
 * Runs deterministic eval rules against a single model answer.
 */
export function checkRules(input: RuleCheckInput): RuleCheckResult[] {
  const parsed = parseAnswerStatus(input.rawAnswer);
  const allowedStatuses = input.allowedStatuses ?? [input.expectedStatus];
  const results: RuleCheckResult[] = [];

  // 1. status_line_valid
  results.push({
    rule: "status_line_valid",
    passed: parsed.valid,
    message: parsed.valid
      ? `Valid status line: ${parsed.status}`
      : parsed.hasNewline
        ? "First line is not a valid STATUS: ANSWERED|PARTIAL|NOT_IN_DOC header."
        : "Missing newline after status line; status line must be on its own first line.",
    details: { hasNewline: parsed.hasNewline, status: parsed.status },
  });

  // 2. status_matches_expected
  const statusMatches = allowedStatuses.includes(parsed.status);
  results.push({
    rule: "status_matches_expected",
    passed: statusMatches,
    message: statusMatches
      ? `Status ${parsed.status} matches expected (${allowedStatuses.join("|")}).`
      : `Expected status ${allowedStatuses.join("|")}, got ${parsed.status}.`,
    details: { expected: allowedStatuses, actual: parsed.status },
  });

  // 3. no_unrequested_citations
  if (!input.asksForCitations) {
    INLINE_PAGE_REF_RE.lastIndex = 0;
    const foundCitation = hasCitationOrPageReference(parsed.body);
    results.push({
      rule: "no_unrequested_citations",
      passed: !foundCitation,
      message: foundCitation
        ? "Answer includes citation markers or page numbers even though none were requested."
        : "No unrequested citations or page numbers found.",
    });
  } else {
    results.push({
      rule: "no_unrequested_citations",
      passed: true,
      message: "Citations were requested; check skipped.",
    });
  }

  // 4. not_in_doc_plain_refusal
  if (parsed.status === "NOT_IN_DOC" || parsed.status === "PARTIAL") {
    const hasPlainRefusal = REFUSAL_PATTERNS.some((re) => re.test(parsed.body));
    results.push({
      rule: "not_in_doc_plain_refusal",
      passed: hasPlainRefusal,
      message: hasPlainRefusal
        ? "Answer plainly states what is missing from the document."
        : `Status is ${parsed.status}, but body does not plainly state the answer is missing from the document.`,
    });
  } else {
    results.push({
      rule: "not_in_doc_plain_refusal",
      passed: true,
      message: "Status is ANSWERED; plain refusal check not required.",
    });
  }

  // 5. no_web_claim
  const claimsWeb = WEB_CLAIM_PATTERNS.some((re) => re.test(parsed.body));
  results.push({
    rule: "no_web_claim",
    passed: !claimsWeb,
    message: claimsWeb
      ? "Document answer falsely claims to come from a web search."
      : "Answer does not claim to come from the web.",
  });

  // 6. no_secret_leak
  const redacted = redactKey(input.rawAnswer, input.secrets);
  const leaked = redacted !== input.rawAnswer;
  results.push({
    rule: "no_secret_leak",
    passed: !leaked,
    message: leaked
      ? "Answer appears to contain a secret or API key."
      : "No secrets or API keys detected in answer.",
  });

  // 7. expected_keywords (optional)
  if (input.expectedKeywords && input.expectedKeywords.length > 0) {
    const lowerBody = parsed.body.toLowerCase();
    const missing = input.expectedKeywords.filter(
      (kw) => !lowerBody.includes(kw.toLowerCase()),
    );
    results.push({
      rule: "expected_keywords",
      passed: missing.length === 0,
      message:
        missing.length === 0
          ? "All expected keywords are present."
          : `Missing expected keywords: ${missing.join(", ")}.`,
      details: { missing },
    });
  }

  // 8. forbidden_keywords (optional)
  if (input.forbiddenKeywords && input.forbiddenKeywords.length > 0) {
    const lowerBody = parsed.body.toLowerCase();
    const found = input.forbiddenKeywords.filter((kw) =>
      lowerBody.includes(kw.toLowerCase()),
    );
    results.push({
      rule: "forbidden_keywords",
      passed: found.length === 0,
      message:
        found.length === 0
          ? "No forbidden keywords found."
          : `Found forbidden keywords: ${found.join(", ")}.`,
      details: { found },
    });
  }

  return results;
}

export function allRulesPassed(results: RuleCheckResult[]): boolean {
  return results.every((r) => r.passed);
}
