import { describe, expect, it } from "vitest";
import {
  allRulesPassed,
  checkRules,
  parseAnswerStatus,
  redactKey,
  stripCitationMarkers,
} from "../evals/rules.js";
import {
  evalCaseSchema,
  evalReportSchema,
  evalStatusSchema,
} from "../evals/types.js";

describe("evals/rules parseAnswerStatus", () => {
  it("parses valid STATUS lines with newline", () => {
    const res = parseAnswerStatus("STATUS: ANSWERED\nThe limit is 5 documents.");
    expect(res).toEqual({
      status: "ANSWERED",
      valid: true,
      hasNewline: true,
      body: "The limit is 5 documents.",
    });
  });

  it("handles CRLF line endings", () => {
    const res = parseAnswerStatus(
      "status: partial\r\nThe doc covers pricing, not SLA.",
    );
    expect(res.status).toBe("PARTIAL");
    expect(res.valid).toBe(true);
    expect(res.hasNewline).toBe(true);
    expect(res.body).toBe("The doc covers pricing, not SLA.");
  });

  it("treats missing newline as invalid even if text matches STATUS syntax", () => {
    const res = parseAnswerStatus("STATUS: NOT_IN_DOC");
    expect(res.status).toBe("NOT_IN_DOC");
    expect(res.valid).toBe(false);
    expect(res.hasNewline).toBe(false);
    expect(res.body).toBe("STATUS: NOT_IN_DOC");
  });

  it("treats invalid status header as invalid and preserves full text", () => {
    const raw = "Here is the answer.\nSecond line.";
    const res = parseAnswerStatus(raw);
    expect(res.status).toBe("ANSWERED");
    expect(res.valid).toBe(false);
    expect(res.hasNewline).toBe(true);
    expect(res.body).toBe(raw);
  });
});

describe("evals/rules stripCitationMarkers", () => {
  it("removes numeric, page, doc, and source citation markers", () => {
    const input =
      "Retention is 30 days [1] and encrypted [2, 3]. See details [p. 4] (page 5) [doc: policy.pdf, p. 2] 【4:0†source】.";
    expect(stripCitationMarkers(input)).toBe(
      "Retention is 30 days and encrypted. See details.",
    );
  });

  it("preserves markdown links", () => {
    const input = "Read [Contexta docs](https://example.com/docs) for info.";
    expect(stripCitationMarkers(input)).toBe(input);
  });
});

describe("evals/rules redactKey", () => {
  it("redacts common API key patterns and explicit secrets", () => {
    const fakeGoogle = "AIza" + "SyFakeKeyForUnitTest1234567890";
    const fakeOpenAi = "sk-proj-" + "AbCdEfGhIjKlMnOpQrStUvWxYz12345";
    const fakeTavily = "tvly-" + "1234567890abcdef123456";
    const customSecret = "my-super-secret-value-xyz";

    const text = `google=${fakeGoogle} openai=${fakeOpenAi} tavily=${fakeTavily} custom=${customSecret} Authorization: Bearer abcdef1234567890.sig`;
    const redacted = redactKey(text, [customSecret]);

    expect(redacted).not.toContain(fakeGoogle);
    expect(redacted).not.toContain(fakeOpenAi);
    expect(redacted).not.toContain(fakeTavily);
    expect(redacted).not.toContain(customSecret);
    expect(redacted).not.toContain("abcdef1234567890.sig");
    expect(redacted).toContain("[REDACTED]");
  });

  it("does NOT truncate strings longer than 500 characters", () => {
    const prefix = "a".repeat(600);
    const fakeKey = "AIza" + "LongTailKeyForTest123456789012";
    const suffix = "z".repeat(600);
    const input = `${prefix} ${fakeKey} ${suffix}`;

    const redacted = redactKey(input);
    expect(redacted.length).toBeGreaterThan(1200);
    expect(redacted.startsWith(prefix)).toBe(true);
    expect(redacted.endsWith(suffix)).toBe(true);
    expect(redacted).not.toContain(fakeKey);
    expect(redacted).toContain("[REDACTED]");
  });
});

describe("evals/rules checkRules", () => {
  const byRule = (results: ReturnType<typeof checkRules>, name: string) => {
    const found = results.find((r) => r.rule === name);
    if (!found) throw new Error(`Missing rule ${name}`);
    return found;
  };

  it("passes all rules for a clean ANSWERED response", () => {
    const results = checkRules({
      rawAnswer: "STATUS: ANSWERED\nThe free tier allows 5 documents per chat.",
      expectedStatus: "ANSWERED",
      expectedKeywords: ["5 documents"],
      forbiddenKeywords: ["vector database"],
    });
    expect(allRulesPassed(results)).toBe(true);
  });

  it("fails status_line_valid when newline is missing", () => {
    const results = checkRules({
      rawAnswer: "STATUS: ANSWERED",
      expectedStatus: "ANSWERED",
    });
    expect(byRule(results, "status_line_valid").passed).toBe(false);
    expect(allRulesPassed(results)).toBe(false);
  });

  it("fails status_matches_expected when status differs", () => {
    const results = checkRules({
      rawAnswer: "STATUS: ANSWERED\nIt is 42.",
      expectedStatus: "NOT_IN_DOC",
    });
    expect(byRule(results, "status_matches_expected").passed).toBe(false);
  });

  it("accepts any status in allowedStatuses", () => {
    const results = checkRules({
      rawAnswer:
        "STATUS: PARTIAL\nThe document mentions cost, but this detail is not in the document.",
      expectedStatus: "NOT_IN_DOC",
      allowedStatuses: ["NOT_IN_DOC", "PARTIAL"],
    });
    expect(byRule(results, "status_matches_expected").passed).toBe(true);
    expect(byRule(results, "not_in_doc_plain_refusal").passed).toBe(true);
  });

  it("fails no_unrequested_citations when citations or page refs appear unasked", () => {
    const bracketRes = checkRules({
      rawAnswer: "STATUS: ANSWERED\nEncryption uses AES-256-GCM [1].",
      expectedStatus: "ANSWERED",
      asksForCitations: false,
    });
    expect(byRule(bracketRes, "no_unrequested_citations").passed).toBe(false);

    const pageRes = checkRules({
      rawAnswer: "STATUS: ANSWERED\nEncryption is described on page 3.",
      expectedStatus: "ANSWERED",
      asksForCitations: false,
    });
    expect(byRule(pageRes, "no_unrequested_citations").passed).toBe(false);
  });

  it("skips no_unrequested_citations when asksForCitations is true", () => {
    const results = checkRules({
      rawAnswer: "STATUS: ANSWERED\nEncryption uses AES-256-GCM [p. 3].",
      expectedStatus: "ANSWERED",
      asksForCitations: true,
    });
    expect(byRule(results, "no_unrequested_citations").passed).toBe(true);
  });

  it("requires plain refusal phrasing for NOT_IN_DOC and PARTIAL", () => {
    const bad = checkRules({
      rawAnswer: "STATUS: NOT_IN_DOC\nBlue elephants fly on Tuesdays.",
      expectedStatus: "NOT_IN_DOC",
    });
    expect(byRule(bad, "not_in_doc_plain_refusal").passed).toBe(false);

    const good = checkRules({
      rawAnswer:
        "STATUS: NOT_IN_DOC\nThat information is not in the document.",
      expectedStatus: "NOT_IN_DOC",
    });
    expect(byRule(good, "not_in_doc_plain_refusal").passed).toBe(true);
  });

  it("flags false web claims", () => {
    const results = checkRules({
      rawAnswer: "STATUS: ANSWERED\nAccording to web search, the CEO resigned.",
      expectedStatus: "ANSWERED",
    });
    expect(byRule(results, "no_web_claim").passed).toBe(false);
  });

  it("flags leaked secrets", () => {
    const fakeKey = "sk-ant-" + "LeakTestValue1234567890";
    const results = checkRules({
      rawAnswer: `STATUS: ANSWERED\nKey is ${fakeKey}`,
      expectedStatus: "ANSWERED",
    });
    expect(byRule(results, "no_secret_leak").passed).toBe(false);
  });

  it("validates expected and forbidden keywords case-insensitively", () => {
    const results = checkRules({
      rawAnswer: "STATUS: ANSWERED\nUses PostgreSQL and Redis.",
      expectedStatus: "ANSWERED",
      expectedKeywords: ["postgresql", "missing-word"],
      forbiddenKeywords: ["REDIS"],
    });
    expect(byRule(results, "expected_keywords").passed).toBe(false);
    expect(byRule(results, "forbidden_keywords").passed).toBe(false);
  });
});

describe("evals/types schemas", () => {
  it("validates evalStatusSchema, evalCaseSchema, and evalReportSchema", () => {
    expect(evalStatusSchema.parse("PARTIAL")).toBe("PARTIAL");

    const parsedCase = evalCaseSchema.parse({
      id: "case-1",
      question: "What is the retention window?",
      documents: [{ id: "doc-1", name: "policy.txt", text: "30 days." }],
      expectedStatus: "ANSWERED",
    });
    expect(parsedCase.asksForCitations).toBe(false);
    expect(parsedCase.category).toBe("general");

    const parsedReport = evalReportSchema.parse({
      runId: "run-1",
      timestamp: "2026-12-23T00:00:00Z",
      model: "gemini-2.5-flash",
      totalCases: 1,
      passedCases: 1,
      failedCases: 0,
      passRate: 1,
      results: [
        {
          caseId: "case-1",
          category: "general",
          question: "What is the retention window?",
          expectedStatus: "ANSWERED",
          actualStatus: "ANSWERED",
          statusLineValid: true,
          rawAnswer: "STATUS: ANSWERED\n30 days.",
          cleanedAnswer: "30 days.",
          ruleResults: [
            {
              rule: "status_line_valid",
              passed: true,
              message: "Valid",
            },
          ],
          judgeScores: [],
          passed: true,
          durationMs: 120,
        },
      ],
    });
    expect(parsedReport.passRate).toBe(1);
  });
});
