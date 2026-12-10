import { type MessageSource, type WebSource } from "@contexta/shared";
import { domainOf, truncateMiddle } from "@/lib/format";

/**
 * Citation model for inline chips. One shape for both document answers
 * (numbered `[n]` markers + streamed sources) and web answers (sources
 * list). Pure helpers only — rendering lives in components/chat/citations.tsx.
 */

export type CitationKind = "document" | "web";

export interface CitationSource {
  /** 1-based source number, matching the `[n]` marker in the answer. */
  n: number;
  kind: CitationKind;
  /** Full display title: file name for documents, page title for web. */
  title: string;
  /** Short chip label: trimmed file name, or the site domain. */
  label: string;
  /** Web only: host name shown in chips, footer rows and popovers. */
  domain?: string;
  /** Web only: destination opened by the row / popover action. */
  url?: string;
  /** Exact quote / passage snippet (document sources and Tavily/mock web sources). */
  snippet?: string;
  /** Document only: 1-based page when the document has pages. */
  page?: number | null;
  /** Document only: owning document, used by "Jump to passage". */
  documentId?: string;
}

const CHIP_LABEL_MAX = 20;

/** "handbook-final-v2.pdf" -> "handbook-final-v2"; long names shrink in the middle. */
export function shortFileLabel(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, "").trim() || fileName;
  return base.length > CHIP_LABEL_MAX ? truncateMiddle(base, CHIP_LABEL_MAX) : base;
}

/** One-letter monogram for a site icon (no remote favicons — ui-spec §6). */
export function sourceMonogram(source: CitationSource): string {
  const from = source.kind === "web" && source.domain ? source.domain : source.label;
  const letter = from.replace(/^www\./, "").match(/[a-z0-9]/i)?.[0];
  return letter ? letter.toUpperCase() : "?";
}

export function docCitations(sources: MessageSource[] | null | undefined): CitationSource[] {
  if (!sources) return [];
  return sources.map((source) => ({
    n: source.n,
    kind: "document",
    title: source.fileName,
    label: shortFileLabel(source.fileName),
    snippet: source.snippet,
    page: source.page,
    documentId: source.documentId,
  }));
}

export function webCitations(sources: WebSource[]): CitationSource[] {
  return sources.map((source, index) => {
    const domain = domainOf(source.url);
    return {
      n: index + 1,
      kind: "web",
      title: source.title,
      label: domain,
      domain,
      url: source.url,
      ...(source.snippet ? { snippet: source.snippet } : {}),
    };
  });
}

/**
 * Match a markdown link href to a web citation: exact URL first, then a
 * unique same-origin match. Returns null when nothing matches.
 */
export function citationForUrl(citations: CitationSource[], href: string): CitationSource | null {
  const exact = citations.find((source) => source.kind === "web" && source.url === href);
  if (exact) return exact;
  let origin: string;
  try {
    origin = new URL(href).origin;
  } catch {
    return null;
  }
  const sameOrigin = citations.filter((source) => {
    if (source.kind !== "web" || !source.url) return false;
    try {
      return new URL(source.url).origin === origin;
    } catch {
      return false;
    }
  });
  return sameOrigin.length === 1 ? sameOrigin[0]! : null;
}

/* ------------------------------------------------------------------ */
/* Marker tokenising                                                   */
/* ------------------------------------------------------------------ */

export type TextSegment =
  | { type: "text"; value: string }
  | { type: "chip"; ns: number[] }
  | { type: "pending"; ns: number[] };

const MARKER_RUN = /\[(\d+)\](?:[ \t]*\[(\d+)\])*/g;

/**
 * Split raw answer text into plain text and citation-marker runs.
 * Consecutive markers (`[1][2]`, `[1] [2]`) become one chip segment.
 * When `options.pending` is true (during active streaming), markers without
 * a matching source yet become `pending` segments so loading chips appear
 * in place; once streaming finishes, unresolved markers stay literal text.
 */
export function segmentCitations(
  text: string,
  validNs: ReadonlySet<number>,
  options?: { pending?: boolean },
): TextSegment[] {
  const pending = options?.pending === true;
  const segments: TextSegment[] = [];
  let cursor = 0;
  for (const match of text.matchAll(MARKER_RUN)) {
    const allNs = [...match[0].matchAll(/\[(\d+)\]/g)].map((m) => Number.parseInt(m[1]!, 10));
    const valid = allNs.filter((n) => validNs.has(n));
    if (valid.length === 0 && !pending) continue;
    const start = match.index;
    if (start > cursor) segments.push({ type: "text", value: text.slice(cursor, start) });
    if (valid.length > 0) {
      segments.push({ type: "chip", ns: valid });
    } else {
      segments.push({ type: "pending", ns: allNs });
    }
    cursor = start + match[0].length;
  }
  if (cursor < text.length) segments.push({ type: "text", value: text.slice(cursor) });
  if (segments.length === 0 && text.length > 0) segments.push({ type: "text", value: text });
  // "setting [1]." reads better as "setting[chip]." than "setting [chip] ."
  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i]!;
    const next = segments[i + 1];
    if (
      (segment.type === "chip" || segment.type === "pending") &&
      next?.type === "text" &&
      /^[.,!?;:)”’]/.test(next.value)
    ) {
      const prev = segments[i - 1];
      if (prev?.type === "text") prev.value = prev.value.replace(/[ \t]+$/, "");
    }
  }
  return segments;
}

/* ------------------------------------------------------------------ */
/* Sentence splitting (for hover highlighting)                         */
/* ------------------------------------------------------------------ */

export interface SentenceChunk {
  text: string;
  /** Every `[n]` number mentioned in the sentence, valid or not. */
  cites: number[];
}

function markerNumbers(text: string): number[] {
  return [...text.matchAll(/\[(\d+)\]/g)].map((m) => Number.parseInt(m[1]!, 10));
}

/**
 * Split a text node into sentences. A boundary is sentence punctuation
 * (or a newline) followed by whitespace and a capital, digit, quote or
 * bracket — decimals and mid-sentence markers stay intact. This is a
 * highlighting heuristic only; mis-splits never change the words shown.
 */
export function splitSentences(text: string, hasTrailingSibling = false): SentenceChunk[] {
  const chunks: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === "\n") {
      chunks.push(text.slice(start, i + 1));
      start = i + 1;
      continue;
    }
    if (ch !== "." && ch !== "!" && ch !== "?") continue;
    // Consume the punctuation run ("...", "?!") plus closing quotes/brackets.
    let j = i + 1;
    while (j < text.length && (text[j] === "." || text[j] === "!" || text[j] === "?")) j++;
    while (j < text.length && (text[j] === '"' || text[j] === "'" || text[j] === ")" || text[j] === "]")) j++;
    if (j >= text.length) {
      if (hasTrailingSibling) {
        chunks.push(text.slice(start, j));
        start = j;
      }
      break;
    }
    if (text[j] !== " " && text[j] !== "\t") continue;
    let k = j;
    while (k < text.length && (text[k] === " " || text[k] === "\t")) k++;
    if (k >= text.length) {
      if (hasTrailingSibling) {
        chunks.push(text.slice(start, j));
        start = j;
      }
      break;
    }
    const next = text[k]!;
    if (/[A-Z0-9"“‘([[]/.test(next)) {
      chunks.push(text.slice(start, j));
      start = j;
      i = j - 1;
    }
  }
  if (start < text.length) chunks.push(text.slice(start));
  return chunks
    .filter((chunk) => chunk.length > 0)
    .map((chunk) => ({ text: chunk, cites: markerNumbers(chunk) }));
}

/** Plain text of a React node tree (for link titles). */
export function extractText(node: unknown): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractText).join("");
  if (node && typeof node === "object" && "props" in node) {
    const props = (node as { props?: { children?: unknown } }).props;
    return extractText(props?.children);
  }
  return "";
}

/**
 * Split runs of adjacent same-label citations ("openai.com +1" in the
 * reference video): consecutive sources sharing a chip label collapse
 * into one chip whose `extra` counts the rest.
 */
export function groupAdjacentByLabel(
  sources: CitationSource[],
): Array<{ primary: CitationSource; extra: number }> {
  const groups: Array<{ primary: CitationSource; extra: number }> = [];
  for (const source of sources) {
    const last = groups[groups.length - 1];
    if (last && last.primary.label === source.label && last.primary.kind === source.kind) {
      last.extra += 1;
    } else {
      groups.push({ primary: source, extra: 0 });
    }
  }
  return groups;
}

/* ------------------------------------------------------------------ */
/* Exact-quote overlap highlighting                                    */
/* ------------------------------------------------------------------ */

const QUOTE_STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "into",
  "are",
  "was",
  "were",
  "can",
  "may",
  "will",
  "not",
  "but",
  "you",
  "your",
  "have",
  "has",
  "had",
  "all",
  "any",
  "per",
  "who",
  "how",
  "what",
  "when",
  "where",
  "which",
  "their",
  "they",
  "them",
  "its",
  "one",
  "two",
  "more",
  "most",
  "such",
  "than",
  "then",
  "also",
  "only",
  "used",
  "using",
  "about",
  "over",
  "under",
]);

interface WordToken {
  norm: string;
  start: number;
  end: number;
  meaningful: boolean;
}

function tokenizeWords(text: string): WordToken[] {
  const tokens: WordToken[] = [];
  for (const match of text.matchAll(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g)) {
    const norm = match[0].toLowerCase();
    const meaningful = (/^\d+$/.test(norm) || norm.length >= 3) && !QUOTE_STOPWORDS.has(norm);
    tokens.push({
      norm,
      start: match.index,
      end: match.index + match[0].length,
      meaningful,
    });
  }
  return tokens;
}

function meaningfulSet(text: string): Set<string> {
  const cleaned = text.replace(/\[\d+\]/g, " ");
  const out = new Set<string>();
  for (const tok of tokenizeWords(cleaned)) {
    if (tok.meaningful) out.add(tok.norm);
  }
  return out;
}

/**
 * Find contiguous spans in `text` whose meaningful words overlap `reference`
 * (bridging up to 2 connector words like "or", "to", "a"). Used both to bold
 * matching terms inside the popover's Exact quote and to highlight the quoted
 * phrase inside a lit sentence.
 */
function matchedRuns(text: string, reference: string): Array<{ start: number; end: number; count: number }> {
  const refWords = meaningfulSet(reference);
  if (refWords.size === 0) return [];
  const tokens = tokenizeWords(text);
  const runs: Array<{ start: number; end: number; count: number }> = [];

  let i = 0;
  while (i < tokens.length) {
    const first = tokens[i]!;
    if (!first.meaningful || !refWords.has(first.norm)) {
      i += 1;
      continue;
    }
    let lastMatchIdx = i;
    let matchCount = 1;
    let gap = 0;
    let j = i + 1;
    while (j < tokens.length && gap <= 2) {
      const next = tokens[j]!;
      if (next.meaningful && refWords.has(next.norm)) {
        lastMatchIdx = j;
        matchCount += 1;
        gap = 0;
      } else {
        gap += 1;
      }
      j += 1;
    }
    if (matchCount >= 2) {
      runs.push({
        start: first.start,
        end: tokens[lastMatchIdx]!.end,
        count: matchCount,
      });
      i = lastMatchIdx + 1;
    } else {
      i += 1;
    }
  }
  return runs;
}

/** Split a snippet into normal and matched-bold runs relative to `sentenceText`. */
export function splitSnippetMatches(
  snippet: string,
  sentenceText?: string,
): Array<{ text: string; matched: boolean }> {
  if (!snippet) return [];
  if (!sentenceText) return [{ text: snippet, matched: false }];
  const runs = matchedRuns(snippet, sentenceText);
  if (runs.length === 0) return [{ text: snippet, matched: false }];

  const parts: Array<{ text: string; matched: boolean }> = [];
  let cursor = 0;
  for (const run of runs) {
    if (run.start > cursor) {
      parts.push({ text: snippet.slice(cursor, run.start), matched: false });
    }
    parts.push({ text: snippet.slice(run.start, run.end), matched: true });
    cursor = run.end;
  }
  if (cursor < snippet.length) {
    parts.push({ text: snippet.slice(cursor), matched: false });
  }
  return parts;
}

/**
 * Split a plain text run inside a lit sentence into normal and highlighted
 * phrase segments when at least two meaningful words overlap `snippet`.
 */
export function splitPhraseHighlights(
  text: string,
  snippet?: string,
): Array<{ text: string; highlighted: boolean }> {
  if (!text || !snippet) return [{ text, highlighted: false }];
  const runs = matchedRuns(text, snippet);
  if (runs.length === 0) return [{ text, highlighted: false }];

  // Pick the strongest run (most matched words; break ties toward the latest
  // phrase right before the citation chip).
  const best = runs.reduce((acc, cur) =>
    cur.count > acc.count || (cur.count === acc.count && cur.start > acc.start) ? cur : acc,
  );
  // Include trailing sentence punctuation attached to the matched phrase.
  let end = best.end;
  while (end < text.length && /[.,;:!?)]/.test(text[end]!)) end += 1;

  const out: Array<{ text: string; highlighted: boolean }> = [];
  if (best.start > 0) out.push({ text: text.slice(0, best.start), highlighted: false });
  out.push({ text: text.slice(best.start, end), highlighted: true });
  if (end < text.length) out.push({ text: text.slice(end), highlighted: false });
  return out;
}
