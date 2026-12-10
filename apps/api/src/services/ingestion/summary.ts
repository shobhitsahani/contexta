import {
  type DocumentSummary,
  DocumentSummarySchema,
} from "@contexta/shared";
import { eq } from "drizzle-orm";
import { getEnv, type Env } from "../../config/env.js";
import { db as defaultDb, type Db } from "../../db/client.js";
import { documents, documentSummaries } from "../../db/schema.js";
import { getProvider, type LLMProvider } from "../llm/index.js";
import { getActiveLlmKey, getLegacyProviderKey } from "../llm/keyStore.js";
import { defaultModelFor } from "../llm/models.js";
import type { ParsedDocument } from "./parse.js";

const SUMMARY_SYSTEM_PROMPT = `You are Contexta's document summarization engine.
Analyze the provided document text and produce a comprehensive, structured JSON summary.

You MUST respond with valid JSON adhering exactly to this schema:
{
  "overview": "A thorough 2-4 paragraph overview explaining what the document is about, its main thesis, scope, and conclusions.",
  "keyPoints": [
    "5 to 10 distinct, substantive key takeaways or core findings from the document."
  ],
  "sections": [
    {
      "title": "Title of section or topic",
      "pageStart": 1,
      "pageEnd": 2,
      "summary": "2-3 sentence summary of what this section covers."
    }
  ]
}

Do not include any text outside the JSON object. Output raw JSON only.`;

function sanitizeJsonString(str: string): string {
  // Strip trailing commas before closing braces and brackets
  return str.replace(/,\s*([\]}])/g, "$1");
}

export function extractJsonFromLlmOutput(output: string): any {
  const trimmed = output.trim();

  // 1. Try direct parse
  try {
    return JSON.parse(trimmed);
  } catch {
    try {
      return JSON.parse(sanitizeJsonString(trimmed));
    } catch {
      // Continue to next strategy
    }
  }

  // 2. Try markdown code block: ```json ... ``` or ``` ... ```
  const codeBlockMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (codeBlockMatch) {
    const blockContent = codeBlockMatch[1].trim();
    try {
      return JSON.parse(blockContent);
    } catch {
      try {
        return JSON.parse(sanitizeJsonString(blockContent));
      } catch {
        // Continue to next strategy
      }
    }
  }

  // 3. Try finding outermost { ... }
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const candidate = trimmed.slice(firstBrace, lastBrace + 1);
    try {
      return JSON.parse(candidate);
    } catch {
      try {
        return JSON.parse(sanitizeJsonString(candidate));
      } catch {
        // Fall through to error
      }
    }
  }

  throw new Error("Could not extract valid JSON from LLM summary response");
}

export interface SummaryCredentials {
  provider: string;
  model: string;
  apiKey: string;
  baseUrl?: string;
}

function isUsableApiKey(key: string | undefined | null): key is string {
  return Boolean(key && key.trim().length > 0 && key.trim() !== "test-key");
}

/**
 * Resolves credentials for document summarization: user's BYOK key first,
 * then mock mode, then server free-tier key / server Gemini key.
 */
export async function resolveSummaryCredentials(options: {
  db?: Db;
  masterKey?: Buffer;
  userId?: string | null;
  env?: Env;
}): Promise<SummaryCredentials | null> {
  const env = options.env ?? getEnv();

  if (options.db && options.masterKey && options.userId) {
    try {
      const active = await getActiveLlmKey(
        options.db,
        options.masterKey,
        options.userId,
      );
      if (active && isUsableApiKey(active.apiKey)) {
        return {
          provider: active.provider,
          model: active.model || defaultModelFor(env, active.provider),
          apiKey: active.apiKey,
          baseUrl: active.baseUrl ?? undefined,
        };
      }
      const legacy = await getLegacyProviderKey(
        options.db,
        options.masterKey,
        options.userId,
      );
      if (legacy && isUsableApiKey(legacy.apiKey)) {
        return {
          provider: legacy.provider,
          model: legacy.model || defaultModelFor(env, legacy.provider),
          apiKey: legacy.apiKey,
          baseUrl: legacy.baseUrl ?? undefined,
        };
      }
    } catch {
      // Fall through to server keys if BYOK lookup is unavailable.
    }
  }

  if (env.LLM_MOCK === "1") {
    return { provider: "mock", model: "mock", apiKey: "mock" };
  }

  if (isUsableApiKey(env.FREE_CHAT_API_KEY)) {
    return {
      provider: env.FREE_CHAT_PROVIDER,
      model: env.FREE_CHAT_MODEL,
      apiKey: env.FREE_CHAT_API_KEY,
    };
  }

  if (isUsableApiKey(env.SERVER_GEMINI_API_KEY)) {
    return {
      provider: "gemini",
      model: env.SERVER_GEMINI_MODEL,
      apiKey: env.SERVER_GEMINI_API_KEY,
    };
  }

  return null;
}

/**
 * Builds a clean, deterministic brief directly from parsed document pages when
 * no LLM key is configured or an LLM summary call cannot complete.
 */
export function buildExtractiveSummary(
  pages: Array<{ pageNumber: number; text: string }>,
): DocumentSummary {
  const nonEmpty = pages
    .map((p) => ({
      pageNumber: p.pageNumber,
      text: p.text.replace(/\s+/g, " ").trim(),
      rawLines: p.text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean),
    }))
    .filter((p) => p.text.length > 0);

  if (nonEmpty.length === 0) {
    return {
      overview: "Document parsed and ready for questions.",
      keyPoints: ["Document text has been indexed for Q&A."],
      sections: [],
    };
  }

  const combined = nonEmpty.map((p) => p.text).join(" ");
  const sentences = combined
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 20);

  let overview = "";
  for (const s of sentences) {
    const candidate = overview ? `${overview} ${s}` : s;
    if (candidate.length > 520 && overview.length > 0) break;
    overview = candidate;
    if (overview.length >= 180) break;
  }
  if (!overview) {
    overview =
      combined.length > 480 ? `${combined.slice(0, 477).trim()}...` : combined;
  }

  const keyPoints: string[] = [];
  const seen = new Set<string>();
  const addPoint = (point: string, minLength = 15) => {
    const clean = point.replace(/^[-*•\d.)\s]+/, "").trim();
    if (clean.length < minLength) return;
    const clipped = clean.length > 180 ? `${clean.slice(0, 177).trim()}...` : clean;
    const key = clipped.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      keyPoints.push(clipped);
    }
  };

  for (const page of nonEmpty) {
    for (const line of page.rawLines) {
      if (keyPoints.length >= 5) break;
      if (/^#{1,3}\s+/.test(line) || /^[-*•]\s+/.test(line)) {
        addPoint(line.replace(/^#{1,3}\s+/, ""), 12);
      }
    }
    if (keyPoints.length >= 5) break;
  }

  for (const s of sentences) {
    if (keyPoints.length >= 5) break;
    if (!overview.includes(s)) {
      addPoint(s);
    }
  }

  if (keyPoints.length < 3) {
    for (let i = 1; i < sentences.length && keyPoints.length < 5; i += 1) {
      addPoint(sentences[i]);
    }
  }

  if (keyPoints.length === 0 && sentences[0]) {
    addPoint(sentences[0], 5);
  }

  if (keyPoints.length === 0) {
    keyPoints.push(
      `Indexed ${nonEmpty.length} page${nonEmpty.length === 1 ? "" : "s"} of readable text.`,
    );
  }

  const sections: DocumentSummary["sections"] = [];
  const maxSections = 6;
  const step = Math.max(1, Math.ceil(nonEmpty.length / maxSections));

  for (let i = 0; i < nonEmpty.length && sections.length < maxSections; i += step) {
    const group = nonEmpty.slice(i, i + step);
    const first = group[0];
    const last = group[group.length - 1];
    const headingLine = first.rawLines.find(
      (l) => /^#{1,3}\s+/.test(l) || (l.length >= 4 && l.length <= 72 && !/[.!?]$/.test(l)),
    );
    const title = headingLine
      ? headingLine.replace(/^#{1,3}\s+/, "").slice(0, 80)
      : first.pageNumber === last.pageNumber
        ? `Page ${first.pageNumber}`
        : `Pages ${first.pageNumber}-${last.pageNumber}`;

    const groupText = group.map((g) => g.text).join(" ");
    const groupSentences = groupText
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 15);
    const summaryText =
      groupSentences.slice(0, 2).join(" ") ||
      (groupText.length > 220 ? `${groupText.slice(0, 217).trim()}...` : groupText);

    sections.push({
      title: title || `Page ${first.pageNumber}`,
      pageStart: first.pageNumber,
      pageEnd: last.pageNumber,
      summary: summaryText.slice(0, 320) || "Section content indexed.",
    });
  }

  return DocumentSummarySchema.parse({
    overview,
    keyPoints,
    sections,
  });
}

/**
 * Generate a structured summary for a document and persist it in document_summaries.
 * Does not throw on LLM failure — marks summary_status as 'failed' or 'pending'
 * while allowing the document itself to remain 'ready'.
 */
export async function generateAndStoreSummary(
  documentId: string,
  parsedDoc: ParsedDocument,
  customDb?: any,
  customLlm?: LLMProvider,
  credentials?: SummaryCredentials,
): Promise<DocumentSummary | null> {
  const db = customDb ?? defaultDb;
  const env = getEnv();

  // Mark status as 'pending'
  await db
    .update(documents)
    .set({ summaryStatus: "pending" })
    .where(eq(documents.id, documentId));

  try {
    const providerId =
      credentials?.provider ??
      (env.LLM_MOCK === "1" ? "mock" : env.FREE_CHAT_PROVIDER);
    const model =
      credentials?.model ??
      (isUsableApiKey(env.FREE_CHAT_API_KEY)
        ? env.FREE_CHAT_MODEL
        : env.SERVER_GEMINI_MODEL);
    const apiKey =
      credentials?.apiKey ??
      (isUsableApiKey(env.FREE_CHAT_API_KEY)
        ? env.FREE_CHAT_API_KEY
        : isUsableApiKey(env.SERVER_GEMINI_API_KEY)
          ? env.SERVER_GEMINI_API_KEY
          : env.FREE_CHAT_API_KEY);
    const baseUrl = credentials?.baseUrl;

    let summary: DocumentSummary;

    if (!customLlm && providerId === "mock") {
      summary = buildExtractiveSummary(parsedDoc.pages);
    } else {
      if (!customLlm && !isUsableApiKey(apiKey)) {
        throw new Error("No LLM API key configured for document summarization");
      }

      let llm: LLMProvider;
      if (customLlm) {
        llm = customLlm;
      } else {
        try {
          llm = getProvider(providerId);
        } catch {
          llm = getProvider("gemini");
        }
      }

      // Limit full text if extremely large (context window protection)
      const maxChars = 200_000;
      const documentText =
        parsedDoc.totalText.length > maxChars
          ? parsedDoc.totalText.slice(0, maxChars) + "\n\n[... truncated for length ...]"
          : parsedDoc.totalText;

      const stream = llm.stream({
        model,
        system: SUMMARY_SYSTEM_PROMPT,
        messages: [
          {
            role: "user",
            content: `Document page count: ${parsedDoc.pageCount}\n\nDocument Text:\n${documentText}`,
          },
        ],
        apiKey,
        baseUrl,
      });

      let fullOutput = "";
      for await (const chunk of stream) {
        if (chunk.text) {
          fullOutput += chunk.text;
        }
      }

      // Parse JSON with multi-strategy extractor
      const rawParsed = extractJsonFromLlmOutput(fullOutput);

      // Normalize potential model idiosyncrasies (e.g., stringified page numbers or missing arrays)
      const normalizedJson = {
        overview:
          typeof rawParsed?.overview === "string" && rawParsed.overview.trim().length > 0
            ? rawParsed.overview.trim()
            : "Overview of document contents and key concepts.",
        keyPoints:
          Array.isArray(rawParsed?.keyPoints) && rawParsed.keyPoints.length > 0
            ? rawParsed.keyPoints
                .filter((k: any) => typeof k === "string" && k.trim().length > 0)
                .map((k: any) => k.trim())
            : ["Document contains structured text and sections."],
        sections: Array.isArray(rawParsed?.sections)
          ? rawParsed.sections.map((sec: any) => ({
              title: String(sec.title || "Section").trim() || "Section",
              pageStart: typeof sec.pageStart === "string" ? parseInt(sec.pageStart, 10) || null : sec.pageStart ?? null,
              pageEnd: typeof sec.pageEnd === "string" ? parseInt(sec.pageEnd, 10) || null : sec.pageEnd ?? null,
              summary: String(sec.summary || "Summary of section contents.").trim() || "Summary of section contents.",
            }))
          : [],
      };

      summary = DocumentSummarySchema.parse(normalizedJson);
    }

    // Clean up any existing summaries for this document
    await db
      .delete(documentSummaries)
      .where(eq(documentSummaries.documentId, documentId));

    // Store Level 0 (Overview + Key Points)
    await db.insert(documentSummaries).values({
      documentId,
      level: 0,
      ordinal: 0,
      title: "Overview",
      pageStart: 1,
      pageEnd: parsedDoc.pageCount,
      text: JSON.stringify({
        overview: summary.overview,
        keyPoints: summary.keyPoints,
      }),
    });

    // Store Level 1 (Sections)
    if (summary.sections && summary.sections.length > 0) {
      await db.insert(documentSummaries).values(
        summary.sections.map((section: any, idx: number) => ({
          documentId,
          level: 1,
          ordinal: idx,
          title: section.title,
          pageStart: section.pageStart ?? 1,
          pageEnd: section.pageEnd ?? section.pageStart ?? 1,
          text: section.summary,
        })),
      );
    }

    // Update document summary status to ready
    await db
      .update(documents)
      .set({ summaryStatus: "ready" })
      .where(eq(documents.id, documentId));

    return summary;
  } catch {
    // Non-fatal for document ingestion; mark summary_status as failed
    await db
      .update(documents)
      .set({ summaryStatus: "failed" })
      .where(eq(documents.id, documentId));
    return null;
  }
}

/**
 * Retrieve stored summary for a document from the database.
 */
export async function getStoredSummary(
  documentId: string,
  customDb?: any,
): Promise<DocumentSummary | null> {
  const db = customDb ?? defaultDb;

  const rows: any[] = await db
    .select()
    .from(documentSummaries)
    .where(eq(documentSummaries.documentId, documentId));

  if (!rows || rows.length === 0) {
    return null;
  }

  const level0 = rows.find((r) => r.level === 0);
  if (!level0) {
    return null;
  }

  let overview: string;
  let keyPoints: string[];

  try {
    const parsedLevel0 = JSON.parse(level0.text);
    overview = parsedLevel0.overview || level0.text;
    keyPoints = parsedLevel0.keyPoints || [];
  } catch {
    overview = level0.text;
    keyPoints = [];
  }

  const sectionRows = rows
    .filter((r) => r.level === 1)
    .sort((a, b) => (a.ordinal ?? 0) - (b.ordinal ?? 0));

  const sections = sectionRows.map((r) => ({
    title: r.title,
    pageStart: r.pageStart,
    pageEnd: r.pageEnd,
    summary: r.text,
  }));

  return {
    overview,
    keyPoints,
    sections,
  };
}
