import { type Document as ContextaDoc, type Source } from "@contexta/shared";
import { getLocalDocumentChunks, searchLocalChunks } from "@/lib/local-doc-index";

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

  // 1. If the user uploaded a file and we have locally extracted chunks, search them first
  if (primaryDoc) {
    const localChunks = getLocalDocumentChunks(primaryDoc.id);
    if (localChunks.length > 0) {
      const isSummaryRequest =
        /summar|overview|main point|key point|tldr|recap|what is this/i.test(q);
      const matched = isSummaryRequest
        ? localChunks.slice(0, 3)
        : searchLocalChunks(localChunks, query, 3);

      if (matched.length === 0) {
        return {
          content: `I couldn't find specific information about **"${query.trim()}"** in **${primaryName}**.\n\nTry asking about topics covered in the document, or check the Brief panel on the left for the extracted key points and entities.`,
          sources: [],
        };
      }

      const sources: Source[] = matched.map((chunk, i) => ({
        n: i + 1,
        documentId: primaryDoc.id,
        fileName: primaryName,
        page: chunk.page,
        snippet:
          chunk.content.length > 240
            ? `${chunk.content.slice(0, 237)}…`
            : chunk.content,
      }));

      const bullets = matched
        .map((chunk, i) => {
          const excerpt =
            chunk.content.length > 220
              ? `${chunk.content.slice(0, 217)}…`
              : chunk.content;
          return `- ${excerpt} [${i + 1}]`;
        })
        .join("\n");

      return {
        content: isSummaryRequest
          ? `### Summary of ${primaryName}\n\nHere are the main passages extracted from **${primaryName}**:\n\n${bullets}`
          : `### From ${primaryName}\n\nHere is what the document states regarding your question:\n\n${bullets}`,
        sources,
      };
    }
  }

  // 2. Built-in sample documents
  const isRoadmap =
    primaryName.toLowerCase().includes("roadmap") ||
    primaryName.toLowerCase().includes("engineering") ||
    primaryName.toLowerCase().includes("full stack");

  const isSummary =
    /summar|overview|main point|key point|tldr|recap|what is this/i.test(q);
  const isDeployment =
    /deploy|deployment|devops|docker|kubernetes|k8s|ci\/?cd|render|vercel|host|infra|cloud/i.test(q);
  const isFrontend =
    /front[- ]?end|react|next|tailwind|css|ui|ux|vitals|ssr/i.test(q);
  const isDatabase =
    /database|db|postgres|pgvector|drizzle|orm|redis|hnsw|vector|sql|schema/i.test(q);
  const isBackend =
    /back[- ]?end|server|api|node|express|sse|stream|rest|endpoint/i.test(q);
  const isRag =
    /\brag\b|embedding|chunk|citation|retrieval|hybrid|rerank/i.test(q);
  const isSecurity =
    /secur|auth|token|encrypt|aes|mfa|password|rate|byok/i.test(q);
  const isVacation = /vacation|carryover|pto|leave/i.test(q);
  const isExpense = /expense|reimburse|travel|receipt/i.test(q);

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

  if (isExpense) {
    return {
      content:
        "### Expense Reimbursement Policy\n\nBusiness and travel expenses must be submitted within **30 days** of the transaction [1].\n\n- Itemized receipts are required for any expense over **$25** [1].\n- Standard per-diem limits apply to meals and lodging.",
      sources: [
        {
          n: 1,
          documentId: docId,
          fileName: primaryName,
          page: 8,
          snippet:
            "Section 6.1: Travel and business expenses must be submitted within 30 days accompanied by itemized receipts for transactions above $25.",
        },
      ],
    };
  }

  if (isRoadmap && isSummary) {
    return {
      content: `### Summary of ${primaryName}\n\nThis document outlines the full-stack engineering architecture, developer milestones, and production standards [1].\n\n- **Frontend**: Next.js App Router, React, Tailwind CSS, and Core Web Vitals budgets [1].\n- **Backend & Data**: Node.js/Express TypeScript APIs, PostgreSQL with Drizzle ORM, \`pgvector\` HNSW search, and Redis rate limiting [2].\n- **Deployment & DevOps**: Vercel (frontend), Render (API + worker), Docker, and automated CI/CD pipelines [3].`,
      sources: [
        {
          n: 1,
          documentId: docId,
          fileName: primaryName,
          page: 1,
          snippet:
            "Section 1.1: Frontend architecture emphasizes Next.js App Router, component modularity, and Core Web Vitals.",
        },
        {
          n: 2,
          documentId: docId,
          fileName: primaryName,
          page: 4,
          snippet:
            "Section 2.3: Backend services use Express, Drizzle ORM, Redis rate limits, and pgvector HNSW persistence.",
        },
        {
          n: 3,
          documentId: docId,
          fileName: primaryName,
          page: 8,
          snippet:
            "Section 3.1: Deployments target Vercel for web, Render for Node APIs, and GitHub Actions CI/CD.",
        },
      ],
    };
  }

  if (isDeployment) {
    return {
      content: `### Deployment & Infrastructure Stack (${primaryName})\n\nThe roadmap specifies a zero-cost, cloud-native deployment stack [1]:\n\n- **Frontend Hosting**: **Vercel** for the Next.js App Router web application and static edge assets [1].\n- **Backend & Worker**: **Render** (long-lived Node.js/Express service) running both the API and the Postgres-backed ingestion worker [1].\n- **Data & Storage**: Managed **PostgreSQL + pgvector** (Neon/Supabase), **Upstash Redis** for rate limiting, and **Cloudflare R2** for object storage [2].\n- **CI/CD**: Automated lint, typecheck, and test pipelines via **GitHub Actions** prior to release [2].`,
      sources: [
        {
          n: 1,
          documentId: docId,
          fileName: primaryName,
          page: 8,
          snippet:
            "Section 3.1: Deploy Next.js on Vercel and the Express API + background worker on Render for persistent SSE and job execution.",
        },
        {
          n: 2,
          documentId: docId,
          fileName: primaryName,
          page: 9,
          snippet:
            "Section 3.2: Managed Neon/Supabase Postgres with pgvector, Upstash Redis, Cloudflare R2, and GitHub Actions CI/CD.",
        },
      ],
    };
  }

  if (isFrontend) {
    return {
      content: `### Frontend Architecture (${primaryName})\n\n- **Framework**: **Next.js (App Router)** with React and TypeScript [1].\n- **Styling**: **Tailwind CSS** driven by semantic CSS variables for light and dark themes [1].\n- **Streaming UX**: Consumes Server-Sent Events (SSE) via \`fetch\` stream readers with clickable \`[n]\` citations [2].`,
      sources: [
        {
          n: 1,
          documentId: docId,
          fileName: primaryName,
          page: 1,
          snippet:
            "Section 1.1: Build with Next.js App Router, Tailwind CSS design tokens, and strict Core Web Vitals budgets.",
        },
        {
          n: 2,
          documentId: docId,
          fileName: primaryName,
          page: 2,
          snippet:
            "Section 1.3: Client chat reads SSE streams directly and maps [n] markers to a collapsible source panel.",
        },
      ],
    };
  }

  if (isDatabase) {
    return {
      content: `### Database & Vector Storage (${primaryName})\n\n- **Primary DB**: **PostgreSQL** with **Drizzle ORM** for type-safe schemas and migrations [1].\n- **Vector Search**: **\`pgvector\`** with HNSW cosine similarity indexes (768-dimensional embeddings) and PostgreSQL \`tsvector\` full-text search [1].\n- **Queue & Rate Limits**: Postgres-backed \`jobs\` table (\`FOR UPDATE SKIP LOCKED\`) for ingestion, plus **Redis** for per-user/IP rate limits [2].`,
      sources: [
        {
          n: 1,
          documentId: docId,
          fileName: primaryName,
          page: 4,
          snippet:
            "Section 2.2: PostgreSQL with Drizzle ORM, 768-dim pgvector HNSW index, and GIN full-text search.",
        },
        {
          n: 2,
          documentId: docId,
          fileName: primaryName,
          page: 5,
          snippet:
            "Section 2.4: Background jobs use FOR UPDATE SKIP LOCKED in Postgres; Redis is reserved for rate limiting.",
        },
      ],
    };
  }

  if (isBackend) {
    return {
      content: `### Backend Architecture (${primaryName})\n\n- **Runtime & Framework**: **Node.js + TypeScript + Express** running as a stateless REST & SSE service [1].\n- **Authentication**: **Better Auth** supporting email/password and Google OAuth with Resend email verification [1].\n- **Streaming & Worker**: Streams LLM responses over **Server-Sent Events (SSE)** (\`delta\`, \`sources\`, \`usage\`, \`done\`, \`error\`) while an in-process worker handles document parsing and embedding [2].`,
      sources: [
        {
          n: 1,
          documentId: docId,
          fileName: primaryName,
          page: 4,
          snippet:
            "Section 2.1: Stateless Express API in TypeScript with Better Auth sessions and Zod request validation.",
        },
        {
          n: 2,
          documentId: docId,
          fileName: primaryName,
          page: 5,
          snippet:
            "Section 2.3: Responses stream via SSE events while ingestion runs asynchronously via Postgres job claims.",
        },
      ],
    };
  }

  if (isRag) {
    return {
      content: `### RAG & Retrieval Pipeline (${primaryName})\n\n- **Chunking**: Heading/paragraph-aware ~600-token chunks with 10–15% overlap [1].\n- **Hybrid Search**: Combines \`pgvector\` cosine similarity and PostgreSQL full-text search using **Reciprocal Rank Fusion (RRF)** [1].\n- **Grounding**: Retrieved chunks are treated strictly as data (not instructions) and cited inline as \`[n]\` [2].`,
      sources: [
        {
          n: 1,
          documentId: docId,
          fileName: primaryName,
          page: 4,
          snippet:
            "Section 2.1: Documents are split into ~600-token chunks and queried via hybrid vector + full-text RRF.",
        },
        {
          n: 2,
          documentId: docId,
          fileName: primaryName,
          page: 6,
          snippet:
            "Section 2.5: Prompts isolate retrieved chunks as untrusted user data to prevent prompt injection.",
        },
      ],
    };
  }

  if (isSecurity) {
    return {
      content: `### Security & BYOK Standards (${primaryName})\n\n- **BYOK Encryption**: User-supplied LLM keys (Gemini, OpenAI, Anthropic) are encrypted at rest with **AES-256-GCM** using per-key random IVs [1].\n- **Access & Rate Limits**: Every query is scoped by \`userId\`, protected by Redis rate limits, and guarded against prompt injection [2].`,
      sources: [
        {
          n: 1,
          documentId: docId,
          fileName: primaryName,
          page: 6,
          snippet:
            "Section 2.3: Provider API keys are encrypted with AES-256-GCM, never logged, and never returned to clients.",
        },
        {
          n: 2,
          documentId: docId,
          fileName: primaryName,
          page: 7,
          snippet:
            "Section 2.6: All vector and document queries enforce strict userId ownership filtering.",
        },
      ],
    };
  }

  return {
    content: `I couldn't find a direct answer to **"${query.trim()}"** in **${primaryName}**.\n\n---\n**Note (Offline Preview):** This workspace is currently using local sample responses because no authenticated API session is active. Upload a \`.txt\` or \`.pdf\` file to search its extracted text directly, or sign in with a configured backend for full LLM-powered RAG.`,
    sources: [],
  };
}
