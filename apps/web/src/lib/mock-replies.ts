import { type Document as ContextaDoc, type Source } from "@contexta/shared";

export function getMockReply(
  query: string,
  attachedDocs: ContextaDoc[] = [],
  chatTitle?: string,
): { content: string; sources: Source[] } {
  const q = query.toLowerCase();
  const primaryDoc = attachedDocs[0];
  const primaryName =
    primaryDoc?.name ||
    (chatTitle
      ? chatTitle
          .replace(/^summary discussion:\s*/i, "")
          .replace(/^summary:\s*/i, "")
          .replace(/\.\.\.$/, "")
          .trim()
      : "") ||
    "Full Stack Engineering Roadmap.pdf";
  const docId = primaryDoc?.id || "doc-1";

  const isRoadmap =
    primaryName.toLowerCase().includes("roadmap") ||
    primaryName.toLowerCase().includes("engineering") ||
    primaryName.toLowerCase().includes("full stack");

  const isSummary =
    /summar|overview|main point|key point|tldr|recap|what is this/i.test(q);
  const isRag = /\brag\b|vector|embedding|pgvector|hnsw|chunk|citation/i.test(q);
  const isBackend = /backend|server|api|node|express|sse|stream/i.test(q);
  const isSecurity = /secur|auth|token|encrypt|aes|mfa|password|rate/i.test(q);
  const isVacation = /vacation|carryover|pto|leave/i.test(q);

  if (isVacation) {
    return {
      content:
        "### Vacation Carryover Policy\n\nEligible full-time employees may carry over up to **5 unused vacation days** into the following calendar year [1].\n\n- Carryover requests must be submitted at least **two weeks before year-end** [2].\n- Unused days beyond the 5-day cap expire on December 31.",
      sources: [
        {
          n: 1,
          documentId: docId,
          fileName: primaryName,
          page: 4,
          snippet:
            "Section 4.2: Eligible employees may carry over up to 5 unused vacation days into the next calendar year.",
        },
        {
          n: 2,
          documentId: docId,
          fileName: primaryName,
          page: 5,
          snippet:
            "Section 4.3: Carryover requests must be submitted through Workday at least two weeks prior to year-end.",
        },
      ],
    };
  }

  if (isRoadmap && isSummary) {
    return {
      content: `### Summary of ${primaryName}\n\nThis document outlines the full-stack engineering architecture, developer milestones, and production standards [1].\n\n- **Frontend**: Component modularity, SSR, and Core Web Vitals budgets [1].\n- **Backend & RAG**: TypeScript APIs, Drizzle ORM, Redis rate limits, and pgvector HNSW search [2].\n- **Delivery**: Automated CI/CD, containerization, and zero-downtime releases [3].`,
      sources: [
        {
          n: 1,
          documentId: docId,
          fileName: primaryName,
          page: 1,
          snippet:
            "Section 1.1: Frontend architecture emphasizes component modularity and performance budgets.",
        },
        {
          n: 2,
          documentId: docId,
          fileName: primaryName,
          page: 4,
          snippet:
            "Section 2.3: Backend services use Redis caching and pgvector HNSW persistence.",
        },
        {
          n: 3,
          documentId: docId,
          fileName: primaryName,
          page: 8,
          snippet:
            "Section 4.1: CI/CD pipelines enforce automated test suites, linting, and zero-downtime releases.",
        },
      ],
    };
  }

  if (isRag || isBackend || isSecurity) {
    return {
      content: `### Grounded Answer (${primaryName})\n\nBased on the indexed sections of **${primaryName}**:\n\n- **Vector Retrieval**: Chunks (~600 tokens, 10–15% overlap) are embedded and indexed in PostgreSQL with \`pgvector\` HNSW [1].\n- **Streaming & Security**: Responses stream via SSE while BYOK provider keys are encrypted at rest with **AES-256-GCM** [2].`,
      sources: [
        {
          n: 1,
          documentId: docId,
          fileName: primaryName,
          page: 4,
          snippet:
            "Section 2.1: Chunks are embedded and indexed in PostgreSQL using pgvector HNSW.",
        },
        {
          n: 2,
          documentId: docId,
          fileName: primaryName,
          page: 6,
          snippet:
            "Section 2.3: Sensitive provider keys are encrypted with AES-256-GCM and never logged.",
        },
      ],
    };
  }

  return {
    content: `Based on **${primaryName}**, the indexed passages confirm that operational procedures and technical standards are documented with verifiable citations [1].\n\nClick **[1]** to inspect the exact source passage and page number.`,
    sources: [
      {
        n: 1,
        documentId: docId,
        fileName: primaryName,
        page: 1,
        snippet: `Excerpt from ${primaryName}: All guidelines are grounded in verified source passages.`,
      },
    ],
  };
}
