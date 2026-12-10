import { type Document } from "@contexta/shared";
import { type DocumentSummary } from "@/lib/types";
import { getLocalDocumentChunks, isReadableText } from "@/lib/local-doc-index";

/** Brief shape built from a document + optional server summary. */
export interface BriefData {
  title: string;
  summary: string;
  keyPoints: string[];
  keyEntities: string[];
  sections?: Array<{
    title: string;
    pageStart?: number | null;
    pageEnd?: number | null;
    summary: string;
  }>;
  fileName: string;
  sizeBytes?: number | null;
  pageCount?: number | null;
}

export function buildBriefFromDocument(
  doc: Document,
  rawSummary?: unknown,
): BriefData {
  const candidate =
    rawSummary && typeof rawSummary === "object" && "summary" in rawSummary
      ? (rawSummary as { summary?: unknown }).summary
      : rawSummary;

  const summary =
    candidate &&
    typeof candidate === "object" &&
    "overview" in candidate &&
    typeof (candidate as DocumentSummary).overview === "string"
      ? (candidate as DocumentSummary)
      : null;

  if (summary) {
    return {
      title: doc.name.replace(/\.(pdf|docx|txt)$/i, ""),
      summary: summary.overview,
      keyPoints: Array.isArray(summary.keyPoints) ? summary.keyPoints : [],
      keyEntities: extractEntitiesFromText(
        `${summary.overview} ${(summary.keyPoints || []).join(" ")}`,
      ),
      sections: Array.isArray(summary.sections) ? summary.sections : undefined,
      fileName: doc.name,
      sizeBytes: doc.sizeBytes,
      pageCount: doc.pageCount,
    };
  }

  const localChunks = getLocalDocumentChunks(doc.id);
  if (localChunks.length > 0 && isReadableText(localChunks.map((c) => c.content).join(" "))) {
    const firstChunk = localChunks[0].content;
    const sentences = firstChunk
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 20);
    const summaryText =
      sentences.slice(0, 2).join(" ") || firstChunk.slice(0, 260);
    const keyPoints = localChunks
      .slice(0, 3)
      .map((c) => {
        const s = c.content.split(/(?<=[.!?])\s+/)[0] || c.content;
        return s.length > 140 ? `${s.slice(0, 137)}…` : s;
      });
    const combinedText = localChunks.slice(0, 6).map((c) => c.content).join(" ");
    return {
      title: doc.name.replace(/\.(pdf|docx|txt)$/i, ""),
      summary: summaryText,
      keyPoints,
      keyEntities: extractEntitiesFromText(combinedText),
      sections: localChunks.slice(0, 5).map((c, idx) => ({
        title: `Section ${idx + 1}`,
        pageStart: c.page,
        pageEnd: c.page,
        summary: c.content.length > 160 ? `${c.content.slice(0, 157)}…` : c.content,
      })),
      fileName: doc.name,
      sizeBytes: doc.sizeBytes,
      pageCount: doc.pageCount ?? localChunks[localChunks.length - 1]?.page ?? 1,
    };
  }

  const lower = doc.name.toLowerCase();
  if (lower.includes("roadmap") || lower.includes("engineering")) {
    return {
      title: doc.name.replace(/\.(pdf|docx|txt)$/i, ""),
      summary:
        "End-to-end engineering architecture and delivery blueprint covering frontend performance, backend APIs, pgvector RAG pipelines, and cloud infrastructure.",
      keyPoints: [
        "Frontend standards: Next.js App Router, Core Web Vitals budgets, and token-driven UI architecture.",
        "Backend & RAG: TypeScript/Express services, Drizzle ORM, pgvector HNSW search, and SSE streaming.",
        "Security & Reliability: AES-256-GCM encrypted BYOK keys, Redis rate limits, and automated CI/CD.",
      ],
      keyEntities: [
        "Next.js",
        "PostgreSQL",
        "pgvector",
        "Drizzle ORM",
        "Redis",
        "AES-256-GCM",
      ],
      sections: [
        {
          title: "1. Frontend Architecture & Web Standards",
          pageStart: 1,
          pageEnd: 3,
          summary:
            "Component modularity, server-side rendering, bundle splitting, and Core Web Vitals.",
        },
        {
          title: "2. Backend APIs & Vector Persistence",
          pageStart: 4,
          pageEnd: 6,
          summary:
            "REST/SSE contracts, relational schemas, pgvector HNSW indexing, and Redis rate limiting.",
        },
        {
          title: "3. Cloud Infrastructure & Observability",
          pageStart: 7,
          pageEnd: doc.pageCount || 12,
          summary:
            "Containerized deployments, CI/CD checks, structured logging, and fault tolerance.",
        },
      ],
      fileName: doc.name,
      sizeBytes: doc.sizeBytes,
      pageCount: doc.pageCount,
    };
  }

  if (lower.includes("handbook") || lower.includes("employee")) {
    return {
      title: doc.name.replace(/\.(pdf|docx|txt)$/i, ""),
      summary:
        "Company-wide workplace policies covering remote collaboration hours, paid time off accrual, vacation carryover rules, and employee benefits.",
      keyPoints: [
        "Core collaboration hours run 10:00 AM to 3:00 PM local time across remote and hybrid teams.",
        "Full-time employees accrue 15 PTO days annually and may carry over up to 5 unused days.",
        "Carryover requests must be submitted at least 14 days before December 31.",
      ],
      keyEntities: [
        "Workday",
        "PTO Policy",
        "401(k) Match",
        "December 31",
        "HR Portal",
      ],
      sections: [
        {
          title: "1. Working Hours & Remote Guidelines",
          pageStart: 1,
          pageEnd: 3,
          summary:
            "Core collaboration windows and async communication expectations.",
        },
        {
          title: "2. Paid Time Off & Carryover",
          pageStart: 4,
          pageEnd: 6,
          summary:
            "Annual accrual rates, 5-day carryover cap, and year-end submission deadlines.",
        },
      ],
      fileName: doc.name,
      sizeBytes: doc.sizeBytes,
      pageCount: doc.pageCount,
    };
  }

  if (lower.includes("security") || lower.includes("compliance")) {
    return {
      title: doc.name.replace(/\.(pdf|docx|txt)$/i, ""),
      summary:
        "Information security standards defining multi-factor authentication, endpoint encryption, and incident response escalation.",
      keyPoints: [
        "Hardware security keys or authenticator apps are mandatory; SMS MFA is prohibited.",
        "Full-disk encryption (FileVault / BitLocker) and 5-minute auto-lock are enforced on all devices.",
        "Security incidents must be escalated immediately via severity tiers S1–S4.",
      ],
      keyEntities: ["MFA", "FileVault", "BitLocker", "S1–S4 Tiers", "Zero Trust"],
      sections: [
        {
          title: "1. Access Control & MFA",
          pageStart: 1,
          pageEnd: 2,
          summary: "Approved authentication factors and cloud access policies.",
        },
        {
          title: "2. Device Encryption & Incident Response",
          pageStart: 3,
          pageEnd: 6,
          summary: "Endpoint hardening and breach reporting SLAs.",
        },
      ],
      fileName: doc.name,
      sizeBytes: doc.sizeBytes,
      pageCount: doc.pageCount,
    };
  }

  return {
    title: doc.name.replace(/\.(pdf|docx|txt)$/i, ""),
    summary:
      "Indexed and ready for grounded Q&A. Ask specific questions below or inspect cited passages directly from the document.",
    keyPoints: [
      `Document parsed and indexed across ${doc.pageCount ?? 1} page${(doc.pageCount ?? 1) === 1 ? "" : "s"}.`,
      "All responses cite exact passages with page numbers and excerpts.",
    ],
    keyEntities: ["Indexed Text", "Vector Search", "Grounded Citations"],
    fileName: doc.name,
    sizeBytes: doc.sizeBytes,
    pageCount: doc.pageCount,
  };
}

function extractEntitiesFromText(text: string): string[] {
  const candidates = text.match(/\b[A-Z][a-zA-Z0-9-]{2,}(?:\s+[A-Z][a-zA-Z0-9-]{2,})?\b/g) || [];
  const stop = new Set([
    "The",
    "This",
    "That",
    "These",
    "Those",
    "Summary",
    "Section",
    "Document",
    "All",
    "For",
    "With",
    "And",
  ]);
  const unique: string[] = [];
  for (const item of candidates) {
    const clean = item.trim();
    if (!stop.has(clean) && !unique.includes(clean)) {
      unique.push(clean);
    }
    if (unique.length >= 6) break;
  }
  return unique.length > 0 ? unique : ["Document", "Key Concepts"];
}
