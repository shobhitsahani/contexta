import { describe, expect, it } from "vitest";
import {
  citationForUrl,
  docCitations,
  groupAdjacentByLabel,
  segmentCitations,
  shortFileLabel,
  sourceMonogram,
  splitPhraseHighlights,
  splitSentences,
  splitSnippetMatches,
  webCitations,
} from "@/lib/citations";

const valid = new Set([1, 2, 3]);

describe("segmentCitations", () => {
  it("turns a single marker into a chip segment", () => {
    expect(segmentCitations("Dropout helps [1].", valid)).toEqual([
      { type: "text", value: "Dropout helps" },
      { type: "chip", ns: [1] },
      { type: "text", value: "." },
    ]);
  });

  it("groups consecutive markers into one segment", () => {
    expect(segmentCitations("Claims [1][2] hold.", valid)).toEqual([
      { type: "text", value: "Claims " },
      { type: "chip", ns: [1, 2] },
      { type: "text", value: " hold." },
    ]);
    expect(segmentCitations("Claims [1] [2] hold.", valid)).toEqual([
      { type: "text", value: "Claims " },
      { type: "chip", ns: [1, 2] },
      { type: "text", value: " hold." },
    ]);
  });

  it("leaves markers without a matching source as literal text", () => {
    expect(segmentCitations("Maybe [9] or [1].", valid)).toEqual([
      { type: "text", value: "Maybe [9] or" },
      { type: "chip", ns: [1] },
      { type: "text", value: "." },
    ]);
    expect(segmentCitations("Only [9] here.", valid)).toEqual([
      { type: "text", value: "Only [9] here." },
    ]);
  });

  it("keeps plain text untouched", () => {
    expect(segmentCitations("No markers at all.", valid)).toEqual([
      { type: "text", value: "No markers at all." },
    ]);
    expect(segmentCitations("", valid)).toEqual([]);
  });

  it("emits pending segments for unresolved markers while streaming", () => {
    expect(segmentCitations("Setting [1].", new Set(), { pending: true })).toEqual([
      { type: "text", value: "Setting" },
      { type: "pending", ns: [1] },
      { type: "text", value: "." },
    ]);
  });
});

describe("splitSentences", () => {
  it("splits sentences and collects their markers", () => {
    const chunks = splitSentences("First claim [1]. Second one [2][3]! Third plain.");
    expect(chunks.map((c) => c.text)).toEqual([
      "First claim [1].",
      " Second one [2][3]!",
      " Third plain.",
    ]);
    expect(chunks.map((c) => c.cites)).toEqual([[1], [2, 3], []]);
  });

  it("does not split decimals or lowercase continuations", () => {
    const chunks = splitSentences("It rose 3.5 points, e.g. because costs fell.");
    expect(chunks).toHaveLength(1);
  });

  it("splits on newlines", () => {
    const chunks = splitSentences("Line one\nLine two");
    expect(chunks.map((c) => c.text)).toEqual(["Line one\n", "Line two"]);
  });

  it("splits trailing sentence boundary before an inline sibling element", () => {
    const chunks = splitSentences("Claude can think [1]. ", true);
    expect(chunks.map((c) => c.text)).toEqual(["Claude can think [1].", " "]);
  });
});

describe("labels and conversions", () => {
  it("shortens file names for chips", () => {
    expect(shortFileLabel("handbook.pdf")).toBe("handbook");
    expect(shortFileLabel("a-very-long-document-name-here.docx")).toContain("…");
  });

  it("maps document sources, keeping snippet and page", () => {
    const citations = docCitations([
      {
        n: 2,
        documentId: "11111111-1111-4111-8111-111111111111",
        fileName: "report.pdf",
        page: 4,
        snippet: "The quote.",
      },
    ]);
    expect(citations).toEqual([
      {
        n: 2,
        kind: "document",
        title: "report.pdf",
        label: "report",
        snippet: "The quote.",
        page: 4,
        documentId: "11111111-1111-4111-8111-111111111111",
      },
    ]);
    expect(docCitations(null)).toEqual([]);
    expect(docCitations(undefined)).toEqual([]);
  });

  it("maps web sources with 1-based numbers and domains", () => {
    const citations = webCitations([
      { title: "Reasoning models", url: "https://openai.com/research/reasoning" },
      { title: "Extended thinking", url: "https://www.anthropic.com/news/thinking" },
    ]);
    expect(citations.map((c) => [c.n, c.label, c.domain])).toEqual([
      [1, "openai.com", "openai.com"],
      [2, "anthropic.com", "anthropic.com"],
    ]);
    expect(sourceMonogram(citations[0]!)).toBe("O");
    expect(sourceMonogram(citations[1]!)).toBe("A");
  });

  it("matches links to web citations by URL then unique origin", () => {
    const citations = webCitations([
      { title: "A", url: "https://openai.com/a" },
      { title: "B", url: "https://openai.com/b" },
      { title: "C", url: "https://x.ai/c" },
    ]);
    expect(citationForUrl(citations, "https://openai.com/b")?.n).toBe(2);
    expect(citationForUrl(citations, "https://x.ai/other")?.n).toBe(3);
    // Two openai.com sources: origin alone is ambiguous.
    expect(citationForUrl(citations, "https://openai.com/other")).toBeNull();
    expect(citationForUrl(citations, "not a url")).toBeNull();
  });

  it("groups adjacent sources sharing a label", () => {
    const citations = webCitations([
      { title: "A", url: "https://openai.com/a" },
      { title: "B", url: "https://openai.com/b" },
      { title: "C", url: "https://x.ai/c" },
    ]);
    const groups = groupAdjacentByLabel(citations);
    expect(groups.map((g) => [g.primary.n, g.extra])).toEqual([
      [1, 1],
      [3, 0],
    ]);
  });

  it("highlights overlapping phrases in sentences and bolds matching quote terms", () => {
    const sentence =
      "OpenAI reasoning models work the same way, with a low, medium or high effort setting [1].";
    const snippet =
      "You can set reasoning effort to low, medium or high, trading answer speed for depth.";

    const sentenceParts = splitPhraseHighlights(
      "OpenAI reasoning models work the same way, with a low, medium or high effort setting.",
      snippet,
    );
    expect(sentenceParts.some((p) => p.highlighted && p.text.includes("low, medium or high effort"))).toBe(true);

    const quoteParts = splitSnippetMatches(snippet, sentence);
    expect(quoteParts.some((p) => p.matched && p.text.includes("low, medium or high"))).toBe(true);
  });
});
