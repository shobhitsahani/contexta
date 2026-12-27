<!-- TODO: add logo -->

# Contexta

**"AI that understands your context."**

Contexta is a full-stack document intelligence and chat application where users upload PDF, DOCX, and TXT files and ask questions grounded in the full document set. By default, the backend sends the full extracted text of every attached document to the model, enforces an explicit `ANSWERED | PARTIAL | NOT_IN_DOC` status protocol, and never searches the web unless the user explicitly clicks **Search the web**—rendering web results in a separate ice-slate card with source links.

---

[![CI](https://github.com/shobhitsahani/contexta/actions/workflows/ci.yml/badge.svg)](https://github.com/shobhitsahani/contexta/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-purple)](LICENSE)
![Version](https://img.shields.io/badge/version-0.1.0-purple)
![PRs Welcome](https://img.shields.io/badge/PRs-welcome-purple)
[![Last Commit](https://img.shields.io/github/last-commit/shobhitsahani/contexta)](https://github.com/shobhitsahani/contexta/commits/main)

## Demo

- **Live deployment:** [https://contexta0x.vercel.app](https://contexta0x.vercel.app) (anonymous interactive demo available at `/demo` using a seeded sample handbook)
<!-- TODO: add screenshot / GIF of the dark workspace chat and ice-slate web answer card -->
<!-- TODO: add screenshot / GIF of the interactive landing page / demo mode -->

## Table of Contents

- [Demo](#demo)
- [Features](#features)
- [How It Works](#how-it-works)
- [Tech Stack](#tech-stack)
- [Architecture at a Glance](#architecture-at-a-glance)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Configuration](#configuration)
- [Usage](#usage)
- [API Overview](#api-overview)
- [Scripts](#scripts)
- [Testing](#testing)
- [RAG Evaluation](#rag-evaluation)
- [Deployment](#deployment)
- [Security](#security)
- [Privacy and Data Handling](#privacy-and-data-handling)
- [Performance and Limits](#performance-and-limits)
- [Observability](#observability)
- [Troubleshooting and FAQ](#troubleshooting-and-faq)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [Code of Conduct](#code-of-conduct)
- [Changelog](#changelog)
- [License](#license)
- [Acknowledgements and Contact](#acknowledgements-and-contact)

## Features

### Available now

- **Multi-document chat:** Attach up to 5 documents per chat on the free tier (`LIMITS.MAX_DOCS_PER_CHAT_FREE`) or 10 with BYOK (`LIMITS.MAX_DOCS_PER_CHAT_BYOK`), subject to a current 5-document per-user upload cap in the documents route.
- **Full-context reading (default) + optional hybrid search:** `FULL_CONTEXT_CHAT=1` sends every extracted page of the chat's attached documents directly in the prompt; setting `FULL_CONTEXT_CHAT=0` (or querying legacy documents without `document_pages`) switches to `pgvector` (or Pinecone) + PostgreSQL full-text search merged with Reciprocal Rank Fusion (RRF).
- **Whole-document summaries:** Automatic and on-demand (`POST /api/documents/:id/summary`) structured summaries (`overview`, `keyPoints`, `sections`) stored in `document_summaries`, with an extractive fallback when no LLM credentials are present.
- **Scanned PDF pipeline:** Automatically detects scanned PDFs (`< 40` chars on `>= 50%` of pages), transcribes in 10-page batches via Gemini Vision, and falls back to `tesseract.js` OCR.
- **Explicit web-search fallback:** Assistant answers begin internally with `STATUS: ANSWERED | PARTIAL | NOT_IN_DOC`; when `PARTIAL` or `NOT_IN_DOC`, the UI offers **Search the web** (1 extra question), routing Gemini models to Google Search grounding and other providers to Tavily, rendered in an ice-slate card (`"From the web, not your document"`).
- **Chat management and rolling summaries:** Multi-chat workspace with rename, pin, delete, search, cursor pagination, and automatic background summarization of older turns into `chats.summary` once recent turns exceed 14 messages.
- **BYOK (Bring Your Own Key):** Encrypted (AES-256-GCM) per-user API keys for Gemini, OpenAI, Anthropic, and custom HTTPS OpenAI-compatible endpoints (protected by SSRF DNS-pinning), plus optional BYOK keys for Tavily web search and AssemblyAI voice STT.
- **Free tier and demo mode:** Server-funded free tier (`10` questions, `50,000` token cap, `10` web searches, `180s` voice dictation) guarded by email verification, daily global cap, circuit breaker, and an anonymous `/demo` route (`5` questions/IP/day).
- **Theme and workspace tools:** Dark (default) and light themes (`#0f0f12` / `#ffffff` with purple accents), inline `[n]` citation chips with passage jump-to-highlight, LibreChat-style conversation bookmarks, local saved prompts (`/commands` with `{{variables}}`) and skills libraries, and live AssemblyAI / Web Speech voice input.

- **CI/CD workflow:** `.github/workflows/ci.yml` runs `pnpm install --frozen-lockfile`, `build`, `typecheck` (API + Web), `lint`, and unit/integration tests on push and pull requests.
- **Vector index (`pgvector` HNSW):** `chunks.embedding` (`vector(768)`) is indexed with `chunks_embedding_hnsw_idx` (`USING hnsw (embedding vector_cosine_ops)`) via reversible Drizzle migration `0005`.

### Roadmap / Planned

- **Containerization:** `Dockerfile` for reproducible API/worker builds.
- **Dedicated ingestion worker & DLQ:** Decoupling the 2 in-process `PgQueue` workers into an external worker process with a dead-letter queue.
- **Cross-encoder reranking:** Reranker stage on top of hybrid RRF fusion for `FULL_CONTEXT_CHAT=0`.
- **Streaming uploads & OpenAPI:** Disk/streamed multipart upload handling (replacing in-memory `multer` buffering) and generated OpenAPI specs.
- **Production telemetry & live RAG evals:** Error tracking (Sentry), OpenTelemetry/Prometheus metrics, and live-provider execution for `eval/run-eval.ts`.

## How It Works

1. Uploaded PDF, DOCX, and TXT files are validated by magic bytes, saved to S3-compatible object storage (or `./uploads` locally), and queued in PostgreSQL (`jobs` table via `FOR UPDATE SKIP LOCKED`).
2. An in-process worker parses text page-by-page into `document_pages` (using Gemini Vision and Tesseract OCR fallback for scanned PDFs), optionally chunks and embeds into `chunks` (`pgvector` or Pinecone), and stores a document summary.
3. On each chat message, the API loads every page of the chat's attached documents (`FULL_CONTEXT_CHAT=1`) or runs hybrid vector + keyword RRF retrieval (`FULL_CONTEXT_CHAT=0`), wraps document text in `<documents>` anti-injection tags, and streams the answer over SSE.
4. If the model reports `PARTIAL` or `NOT_IN_DOC`, the UI displays a **Search the web** button; clicking it runs a sanitized standalone query through Gemini Search grounding or Tavily and appends a separate ice-slate web card.

For full HLD/LLD diagrams, database schema inventory, and ADRs, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Tech Stack

| Layer | Technology | Why |
|---|---|---|
| Frontend | Next.js `15.5.29` (App Router), React `19.0.0`, Tailwind CSS `^3.4.17`, `@radix-ui/react-dialog` `^1.3.2`, `sonner` `^2.0.8` | SSR/App Router, same-origin `/api/*` rewrites & `/api/auth` proxy, accessible dialogs, and dark/light CSS-variable theming |
| Backend API | Node.js `>=22`, Express `^5.3.0`, Zod `^4.6.7`, custom redacted JSON logger | ESM TypeScript API, strict schema validation from `@contexta/shared`, and long-lived SSE streaming |
| Authentication | Better Auth `^1.7.26` + `@better-auth/drizzle-adapter` `^1.7.26` | Cookie-backed sessions (`scrypt` passwords), email verification, password reset, and Google OAuth |
| Database & Queue | PostgreSQL 16 (`pgvector/pgvector:pg16`), Drizzle ORM `^0.45.4`, `pg` `^8.23.1`, `@electric-sql/pglite` `^0.5.17` (dev/test) | Relational storage, `document_pages` full-context store, `pgvector` embeddings, and transactional `FOR UPDATE SKIP LOCKED` job queue |
| Cache & Rate Limits | Redis (`redis:7-alpine`), `ioredis` `^6.0.0` (in-memory fallback) | Atomic Lua fixed-window rate limits, daily global/demo quota counters, in-flight user locks, and demo TTL history |
| Object Storage | S3-compatible AWS SigV4 client (`B2_*` / `R2_*` / `S3_*`), local `./uploads` fallback | Zero-cost private document storage (Backblaze B2 / Cloudflare R2) with zero SDK bloat |
| AI & Ingestion | Vercel AI SDK `ai ^7.1.1` (`@ai-sdk/google`, `@ai-sdk/openai`, `@ai-sdk/anthropic`), `pdf-parse ^2.4.5`, `mupdf ^1.28.6`, `mammoth ^1.13.0`, `tesseract.js ^7.0.0` | Multi-provider LLM streaming (Gemini, OpenAI, Anthropic, OpenAI-compatible), PDF rasterization, Vision/OCR, and DOCX/TXT parsing |
| Search, Voice & Email | Gemini Google Search grounding, Tavily REST API, AssemblyAI STT, Resend `^6.39.0` | Explicit web-search fallback, live voice dictation tokens, and transactional verification/reset emails |
| Testing & Tooling | `pnpm@10.30.3`, TypeScript `5.9.3`, ESLint `^10.15.0`, Vitest `^5.1.1`, Playwright `^1.65.2`, `@axe-core/playwright` `^4.14.1` | Monorepo workspace scripts, isolated unit/integration tests, and Chromium E2E + WCAG accessibility checks |

## Architecture at a Glance

```mermaid
flowchart LR
  User["Browser (Next.js App)"] -->|"Same-origin /api/auth/*"| AuthProxy["Next.js Route Handler (/api/auth/[...path])"]
  User -->|"Same-origin /api/*"| Rewrites["Next.js Rewrites"]
  AuthProxy --> API["Express API + In-Process PgQueue Workers (apps/api)"]
  Rewrites --> API
  API --> PG["PostgreSQL + pgvector (Neon / Docker)"]
  API --> Redis["Redis (Upstash / Docker / Memory fallback)"]
  API --> Obj["Object Storage (Backblaze B2 / R2 / ./uploads)"]
  API -->|"Full-context or RAG"| LLM["Gemini / OpenAI / Anthropic / BYOK"]
  API -->|"User-clicked only"| Search["Gemini Search Grounding / Tavily"]
  API -->|"Email / Voice"| Ext["Resend / AssemblyAI"]
```

Detailed sequence diagrams, ER diagram, and module boundaries live in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Project Structure

```text
Contexta/
├── apps/
│   ├── api/                        # Express 5 ESM backend + PgQueue workers
│   │   ├── drizzle/                # SQL migrations (0000–0005) + down/ rollback scripts
│   │   ├── e2e/                    # Playwright API test server bootstrap
│   │   ├── src/
│   │   │   ├── auth/               # Better Auth setup, Resend/console email, disposable email list
│   │   │   ├── config/             # Zod env schema & production secret assertions
│   │   │   ├── db/                 # Drizzle client, 19-table schema, PGlite dev fallback, repositories
│   │   │   ├── lib/                # AppError, redacted JSON logger, token estimator, validate helper
│   │   │   ├── middleware/         # Session auth, requestId, Redis/memory rate limiter
│   │   │   ├── queue/              # PgQueue (SELECT ... FOR UPDATE SKIP LOCKED)
│   │   │   ├── routes/             # bookmarks, chats, demo, documents, me, messages, settings, usage, voice, webSearch
│   │   │   ├── scripts/            # orphans.ts, usage-report.ts
│   │   │   └── services/           # ingest/ingestion, llm (+SSRF/AES), quota, retrieval, search, storage, vector, voice
│   │   ├── tests/                  # Vitest suites (config, integration, lib, qa, repositories, routes, services, unit)
│   │   └── __tests__/              # Legacy/ingestion Vitest suites
│   └── web/                        # Next.js 15 App Router frontend
│       ├── e2e/                    # Playwright specs (a11y, auth, demo, journey, theme)
│       ├── scripts/                # contrast.mjs (WCAG AA), lighthouse.mjs
│       └── src/
│           ├── app/                # Landing, (auth), (app) dashboard/documents/prompts/skills/settings, /demo, /api/auth proxy
│           ├── components/         # workspace, sidebar, chat, documents, dialogs, web-search, landing
│           ├── context/            # AppProvider (chats, documents, bookmarks)
│           └── lib/                # API fetch/SSE client, session-guard, voice-stream, citations, localStorage helpers
├── packages/
│   └── shared/                     # @contexta/shared: LIMITS, Zod schemas, ErrorCode, API_ROUTES
├── docs/                           # api.md, decisions.md, ui-spec.md, ui-analysis.md, ARCHITECTURE.md
├── eval/                           # Offline RAG eval harness (68 questions, 7 sample docs, results.md)
├── docker-compose.yml              # Local pgvector (Postgres 16) + Redis 7
├── .env.example                    # Documented environment template
├── plan.md                         # UI/UX revamp orchestration plan
├── LICENSE                         # MIT License
└── package.json                    # pnpm workspace root scripts
```

## Getting Started

### Prerequisites

- **Node.js** `>= 22`
- **pnpm** `10.30.3` (`corepack enable` or `npm i -g pnpm@10.30.3`)
- **Docker** (Docker Desktop / Compose v2) for PostgreSQL (`pgvector`) and Redis

> Note: No `Dockerfile` exists in the repository yet (containerizing the API is Planned).

### 1. Clone and install

```bash
git clone <your-repo-url> contexta
cd contexta
pnpm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env` (or `apps/api/.env`) and set secrets before running migrations or the API:

```bash
cp .env.example .env
```

Key `.env.example` groups:

- **Core & Auth (`PORT`, `DATABASE_URL`, `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET`, `WEB_ORIGIN`, `KEY_ENCRYPTION_SECRET`):** Generate 32-byte secrets for `BETTER_AUTH_SECRET` and `KEY_ENCRYPTION_SECRET`.
- **OAuth & Email (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`):** Optional in local dev; without `RESEND_API_KEY`, verification/reset emails are logged locally without secrets.
- **Redis & Quotas (`REDIS_URL`, `GLOBAL_DAILY_QUESTION_CAP`, `DEMO_DAILY_CAP`):** `REDIS_URL` uses in-memory fallbacks when unset.
- **LLM, OCR & Retrieval (`FREE_CHAT_API_KEY`, `SERVER_GEMINI_API_KEY`, `EMBEDDING_API_KEY`, `FULL_CONTEXT_CHAT`, `LLM_MOCK`):** Set `LLM_MOCK=1` to test the full app locally without any external provider key.
- **Storage, Search & Vector (`STORAGE_DRIVER`, `B2_*`, `VECTOR_STORE`, `PINECONE_*`, `TAVILY_API_KEY`):** Unset `STORAGE_DRIVER` writes uploads to `./uploads`.

### 3. Start PostgreSQL and Redis

```bash
docker compose up -d
```

If Postgres is unavailable in `NODE_ENV=development`, `apps/api` automatically falls back to an embedded PGlite database at `apps/api/.pglite-data` (note: PGlite does not support `pgvector`, so keep Docker running when testing vector search).

### 4. Run database migrations and build `@contexta/shared`

```bash
pnpm --filter @contexta/shared build
pnpm db:migrate
```

### 5. Start the dev servers

```bash
pnpm dev
```

This runs `@contexta/api` (`http://localhost:3001`) and `@contexta/web` (`http://localhost:3000`) in parallel. On boot with `DEMO_SEED_ENABLED=true`, the API seeds the sample demo document automatically.

### 6. Verify health

```bash
curl http://localhost:3001/health
# Expected: {"status":"ok"}
```

## Configuration

Every environment variable across `.env.example`, `apps/api/src/config/env.ts`, `apps/api/src/services/storage.ts`, and `apps/web` is listed below.

### Backend Core, Database, Auth & Email

| Name | Required | Default | Description |
|---|---|---|---|
| `NODE_ENV` | No | `development` | `development`, `production`, or `test`. |
| `PORT` | No | `3001` | Express HTTP listen port. |
| `DATABASE_URL` | Prod | `postgresql://localhost:5432/contexta` | PostgreSQL connection URI (`.env.example` sets `postgresql://contexta:contexta@localhost:5432/contexta`). |
| `BETTER_AUTH_URL` | Prod | `http://localhost:3001` | Public URL of the API used for Better Auth callbacks and email links. |
| `BETTER_AUTH_SECRET` | Prod | `dev-only-better-auth-secret-change-me` | Signing secret (`>= 32` chars). Required in `production`. |
| `WEB_ORIGIN` | No | `http://localhost:3000` | Allowed frontend origin for CORS, CSRF Origin/Referer checks, and Better Auth `trustedOrigins`. |
| `KEY_ENCRYPTION_SECRET` | Prod | `'a'.repeat(32)` | 32-byte AES-256-GCM master key (64 hex chars, 44 base64 chars, or 32-byte raw). Required in `production`. |
| `GOOGLE_CLIENT_ID` | No | — | Google OAuth client ID (must be paired with `GOOGLE_CLIENT_SECRET`). |
| `GOOGLE_CLIENT_SECRET` | No | — | Google OAuth client secret (must be paired with `GOOGLE_CLIENT_ID`). |
| `RESEND_API_KEY` | No | — | Resend API key. When unset, emails log safely in console/test mailbox. |
| `EMAIL_FROM` | No | `Contexta <onboarding@resend.dev>` | Sender address for verification, reset, and deletion confirmation emails. |
| `REDIS_URL` | No | — | Redis URI (`redis://localhost:6379` in `.env.example`). Falls back to in-memory stores when unset. |
| `TRUST_PROXY` | No | `0` | Reverse proxy hops in front of Express (`1` on Render) for `req.ip`. |

### AI Providers, Ingestion, Retrieval & Search

| Name | Required | Default | Description |
|---|---|---|---|
| `FREE_CHAT_API_KEY` | No | `test-key` | Server-side API key used for the free tier (`test-key` only valid in `test` mode). |
| `FREE_CHAT_PROVIDER` | No | `gemini` | Free-tier provider: `gemini`, `openai`, or `anthropic`. |
| `FREE_CHAT_MODEL` | No | `gemini-3.5-flash-lite` | Free-tier chat model (`DEFAULT_MODELS.gemini`). |
| `FREE_TOKEN_CAP` | No | `50000` | Free-tier token budget cap per user. |
| `SERVER_GEMINI_API_KEY` | No | — | Server Gemini key used for scanned-PDF Vision transcription. |
| `SERVER_GEMINI_MODEL` | No | `gemini-3.5-flash-lite` | Vision model (`DEFAULT_MODELS.gemini`). |
| `EMBEDDING_API_KEY` | No | `test-key` | Gemini embedding API key; ingestion skips embedding when unset or `test-key`. |
| `EMBEDDING_MODEL` | No | `gemini-embedding-2` | Embedding model name (`gemini-embedding-001` rollback supported). |
| `EMBEDDING_DIMENSIONS` | No | `768` | Vector embedding dimensions (`vector(768)`). |
| `FULL_CONTEXT_CHAT` | No | `'1'` | `'1'` sends all `document_pages` per chat; `'0'` uses vector/hybrid chunk retrieval. |
| `DEFAULT_TOP_K` | No | `8` | Top-k chunks retrieved in RAG mode. |
| `DEFAULT_SCORE_THRESHOLD` | No | `0.3` | Minimum cosine similarity score for RAG chunk filtering. |
| `HYBRID_SEARCH_ENABLED` | No | `true` | Combines vector search + PostgreSQL FTS via RRF (`k=60`) in RAG mode. |
| `VECTOR_STORE` | No | `pgvector` | `pgvector` or `pinecone`. |
| `PINECONE_API_KEY` | If Pinecone | — | Required in `production` when `VECTOR_STORE=pinecone`. |
| `PINECONE_INDEX` | If Pinecone | — | Required in `production` when `VECTOR_STORE=pinecone`. |
| `OCR_ENGINE` | No | `tesseract` | `tesseract` or `off` (disables Tesseract fallback). |
| `OCR_LANG` | No | `eng` | Tesseract OCR language code. |
| `LLM_MOCK` | No | `'0'` | `'1'` enables deterministic offline mock LLM and mock search strategies. |
| `ALLOW_LOCAL_LLM_URLS` | No | `false` | Allows `http://localhost` custom BYOK URLs outside `production` only. |
| `PROVIDER_TIMEOUT_MS` | No | `8000` | Timeout (ms) for BYOK key validation probes. |
| `OPENAI_DEFAULT_MODEL` | No | `gpt-4.1-mini` | Default OpenAI BYOK model. |
| `ANTHROPIC_DEFAULT_MODEL` | No | `claude-sonnet-4-5` | Default Anthropic BYOK model. |
| `GEMINI_DEFAULT_MODEL` | No | `gemini-3.5-flash-lite` | Default Gemini BYOK model (`DEFAULT_MODELS.gemini`). |
| `WEB_SEARCH_ENABLED` | No | `true` | Enables user-triggered web search endpoints. |
| `TAVILY_API_KEY` | No | — | Server Tavily key for non-Gemini web search and Gemini grounding fallback. |
| `TAVILY_MAX_RESULTS` | No | `5` | Max Tavily results per query (`1`–`10`). |
| `SEARCH_TIMEOUT_MS` | No | `20000` | Timeout (ms) for web search calls. |
| `FREE_VOICE_SECONDS_CAP` | No | `180` | Free AssemblyAI speech-to-text seconds per user. |
| `ASSEMBLYAI_API_KEY` | No | — | Server AssemblyAI API key for streaming STT tokens. |

### Object Storage, Quotas & Rate Limits

| Name | Required | Default | Description |
|---|---|---|---|
| `STORAGE_DRIVER` | No | — | `s3`, `b2`, or `r2` enables S3 SigV4 storage; unset uses local disk (`./uploads`) or memory in `test`. |
| `LOCAL_STORAGE_DIR` | No | `./uploads` | Directory used by `LocalStorageService`. |
| `B2_ENDPOINT` / `R2_ENDPOINT` / `S3_ENDPOINT` | If S3/B2/R2 | — | S3-compatible endpoint URL (e.g. `https://s3.us-west-004.backblazeb2.com`). |
| `B2_KEY_ID` / `R2_ACCESS_KEY_ID` / `S3_ACCESS_KEY_ID` | If S3/B2/R2 | — | S3-compatible access key ID. |
| `B2_APPLICATION_KEY` / `R2_SECRET_ACCESS_KEY` / `S3_SECRET_ACCESS_KEY` | If S3/B2/R2 | — | S3-compatible secret key. |
| `B2_BUCKET` / `R2_BUCKET` / `S3_BUCKET` | No | `contexta-documents` | Target bucket name. |
| `B2_REGION` / `R2_REGION` / `S3_REGION` | No | `auto` | Region string (auto-parsed from `s3.<region>.backblazeb2.com` if omitted). |
| `GLOBAL_DAILY_QUESTION_CAP` | Prod | `0` | Global UTC daily cap across free + demo questions (`0` disables locally; `> 0` required in `production`). |
| `DEMO_DAILY_CAP` | No | `5` | Anonymous `/demo` questions per IP per day. |
| `DEMO_HISTORY_TTL_SECONDS` | No | `3600` | Redis/memory TTL for anonymous demo chat history. |
| `DEMO_SEED_ENABLED` | No | `true` | Seeds the sample demo handbook on API boot. |
| `CIRCUIT_BREAKER_THRESHOLD` | No | `3` | Provider rate-limit errors before tripping the free-tier circuit breaker. |
| `CIRCUIT_BREAKER_COOLDOWN_MS` | No | `60000` | Circuit breaker cooldown duration (ms). |
| `INFLIGHT_LOCK_TTL_MS` | No | `120000` | Per-user concurrent question lock TTL (ms). |
| `AUTH_IP_RATE_LIMIT_MAX` / `_WINDOW_MS` | No | `30` / `60000` | Auth route per-IP limit and window. |
| `SIGNUP_IP_RATE_LIMIT_MAX` / `_WINDOW_MS` | No | `5` / `86400000` | Sign-up per-IP daily limit and window. |
| `CHAT_USER_RATE_LIMIT_MAX` / `_WINDOW_MS` | No | `120` / `60000` | Chats, bookmarks, and messages per-user limit and window. |
| `SETTINGS_USER_RATE_LIMIT_MAX` / `_WINDOW_MS` | No | `20` / `60000` | Settings endpoints per-user limit and window. |
| `USAGE_USER_RATE_LIMIT_MAX` / `_WINDOW_MS` | No | `60` / `60000` | Usage, web-search usage, and voice per-user limit and window. |
| `DOCUMENT_USER_RATE_LIMIT_MAX` / `_WINDOW_MS` | No | `30` / `86400000` | Document uploads per-user daily limit and window. |

### Frontend (`apps/web`)

| Name | Required | Default | Description |
|---|---|---|---|
| `NEXT_PUBLIC_API_URL` | Prod | `http://localhost:3001` | Backend API origin used server-side by `next.config.mjs` rewrites and `/api/auth/[...path]` proxy. |
| `NEXT_PUBLIC_APP_URL` | No | `window.location.origin` | Frontend canonical origin used when building OAuth/verification callback URLs. |

## Usage

1. **Sign up & verify email:** Create an account at `/signup` (or use Google OAuth). Unverified accounts can log in, but uploads, chat messages, web search, and voice tokens return `403 EMAIL_NOT_VERIFIED` until verified.
2. **Upload a document:** Click `+` in the composer or open the Documents panel to upload a `.pdf`, `.docx`, or `.txt` file. First-time free-tier users must accept the Gemini privacy notice (`POST /api/me/privacy-ack`). Wait until ingestion status transitions from `uploaded` / `processing` to `ready`.
3. **Ask questions:** Type in the composer and press Enter. Answers stream in real time with `[n]` citation chips (click or hover for passage excerpts and page jump-to-highlight).
4. **Add your own API key (BYOK):** Open **Settings -> API key**, choose `Gemini`, `OpenAI`, `Anthropic`, or `OpenAI-compatible` (HTTPS `baseUrl` + model name), click **Test**, then **Save**. You can also configure personal **Tavily** and **AssemblyAI** keys.
5. **Search the web (explicit only):** If an answer is `PARTIAL` or `NOT_IN_DOC`, click **Search the web** beneath the message (or toggle the composer **Search** button). Results appear in a separate ice-slate card labeled **From the web, not your document** with up to 5 source links.

## API Overview

All JSON errors follow `{ "error": { "code": "...", "message": "...", "requestId": "..." } }`. No OpenAPI/Swagger spec exists yet (Planned).

| Group | Key Endpoints | Auth / Rate Limit |
|---|---|---|
| Health | `GET /health` | Public (`{ "status": "ok" }`) |
| Auth | `ALL /api/auth/*` (Better Auth email/password, verify, reset, Google) | `authIpLimiter` (30/min/IP) + `signupIpLimiter` (5/day/IP) |
| Account | `GET /api/me`, `POST /api/me/privacy-ack`, `GET /api/me/export`, `DELETE /api/me` | `requireAuth` |
| Documents | `POST/GET /api/documents`, `GET/DELETE /api/documents/:id`, `POST /api/documents/:id/retry`, `GET/POST /api/documents/:id/summary` | `requireAuth` + `requireVerified` + `documentsLimiter` (30/day) |
| Chats & Bookmarks | `POST/GET /api/chats`, `GET/PATCH/DELETE /api/chats/:id`, `POST/DELETE /api/chats/:id/documents`, `GET /api/chats/:id/messages`, `PUT /api/chats/:id/bookmarks`, `GET/POST/PATCH/DELETE /api/bookmarks` | `requireAuth` + `chatsLimiter` (120/min/user) |
| Streaming & Web Search | `POST /api/chats/:id/messages` (SSE), `POST /api/messages/:id/web-search` (SSE), `POST /api/chats/:id/web-search` (SSE) | `requireAuth` + `requireVerified` + `llmIpLimiter` (20/min/IP) + `messagesLimiter` |
| Settings (BYOK) | `POST /api/settings/llm-key/test`, `GET/PUT/DELETE /api/settings/llm-key`, `GET /api/settings/llm-models`, `GET/PUT/DELETE /api/settings/voice-key`, `GET/PUT/DELETE /api/settings/web-search-key` | `requireAuth` + `settingsLimiter` (20/min/user) |
| Usage & Voice | `GET /api/usage`, `GET /api/web-search/usage`, `GET /api/voice/usage`, `POST /api/voice/token`, `POST /api/voice/usage` | `requireAuth` (+ `requireVerified` on `/api/voice`) + `usageLimiter` |
| Demo | `POST/GET/DELETE /api/demo/session`, `POST /api/demo/messages` (SSE) | Public + `demoLimiter` (20/min/IP) |

Full endpoint payloads and SSE event schemas (`status`, `delta`, `sources`, `web_sources`, `usage`, `done`, `error`) are documented in [docs/api.md](docs/api.md).

## Scripts

### Root (`package.json`)

| Script | Command | Purpose |
|---|---|---|
| `pnpm dev` | `pnpm --parallel --filter @contexta/api --filter @contexta/web run dev` | Run API and Web dev servers concurrently. |
| `pnpm build` | `pnpm --filter @contexta/shared build && pnpm --filter @contexta/api build` | Build shared schemas and API bundle (does not build `@contexta/web`). |
| `pnpm typecheck` | `pnpm --filter @contexta/shared typecheck && pnpm --filter @contexta/api typecheck` | Typecheck shared and API packages. |
| `pnpm lint` | `eslint .` | Run root ESLint flat config across the repo. |
| `pnpm test` | `pnpm --filter @contexta/api test` | Run API Vitest suite. |
| `pnpm db:generate` | `pnpm --filter @contexta/api db:generate` | Generate Drizzle SQL migrations. |
| `pnpm db:migrate` | `pnpm --filter @contexta/api db:migrate` | Apply Drizzle migrations via `tsx`. |

### Package scripts (`@contexta/api`, `@contexta/web`, `@contexta/shared`)

| Package | Script | Purpose |
|---|---|---|
| `@contexta/api` | `dev` / `start` / `build` / `typecheck` | Run (`tsx watch`), serve compiled `dist/index.js`, compile `tsconfig.build.json`, check types. |
| `@contexta/api` | `test` / `test:watch` | Run Vitest suites (`tests/` + `__tests__/`). |
| `@contexta/api` | `db:migrate:prod` / `db:orphans` / `usage:report` | Run compiled prod migrations, inspect orphaned doc rows, print daily usage summary. |
| `@contexta/web` | `dev` / `build` / `start` / `lint` / `typecheck` | Next.js dev, prod build, prod server, `next lint`, and `tsc --noEmit`. |
| `@contexta/web` | `test` / `test:contrast` / `test:lighthouse` | Vitest jsdom unit tests, 52-pair WCAG AA token contrast check, Lighthouse audit. |
| `@contexta/web` | `test:e2e` / `test:e2e:ui` | Playwright Chromium E2E suite (auto-starts Docker Postgres/Redis, API `LLM_MOCK=1`, Web). |
| `@contexta/shared` | `build` / `typecheck` | Compile and typecheck shared limits, Zod schemas, and error codes. |

## Testing

| Suite | Scope | Command |
|---|---|---|
| API Unit, Service, Route, Integration & QA | 76 Vitest files across `apps/api/tests` & `apps/api/__tests__` (uses PGlite + `LLM_MOCK`) | `pnpm test` |
| Web Unit & Component | 16 Vitest (`jsdom`) files in `apps/web/src/**/*.test.{ts,tsx}` | `pnpm --filter @contexta/web test` |
| End-to-End & Accessibility | 5 Playwright specs (`auth`, `demo`, `journey`, `theme`, `a11y` via `@axe-core/playwright`) | `pnpm --filter @contexta/web test:e2e` |
| Design Token Contrast | 52 fg/bg token pairs (26 dark, 26 light) in `globals.css` against WCAG AA | `pnpm --filter @contexta/web test:contrast` |
| Lighthouse Audit | Headless Chrome audit of `/`, `/login`, `/demo`, `/privacy` | `pnpm --filter @contexta/web test:lighthouse` |
| Typecheck & Lint | TypeScript + ESLint across shared, API, and web | `pnpm typecheck && pnpm lint && pnpm --filter @contexta/web typecheck && pnpm --filter @contexta/web lint` |

## RAG Evaluation

The `eval/` directory holds a reproducible retrieval and summary-quality harness targeting the optional chunked RAG pipeline:

- **Dataset:** `eval/questions.json` contains **68 questions** (40 answerable, 12 unanswerable, 8 multi-part, 8 follow-up) across 4 core documents in `eval/documents/` (7 `.txt` files total), plus `eval/summary-checks.json` (required facts and forbidden hallucinations).
- **Runner:** Execute `npx tsx eval/run-eval.ts` to update `eval/results.md`.
- **Important caveat:** `eval/run-eval.ts` currently runs **offline** using `FakeEmbedder(768)` and `FakeLLMProvider` with in-memory cosine + keyword RRF (`k=60`) rather than live Gemini embeddings, `pgvector`, or live LLM summarization. Running live-provider RAG evaluations against real embeddings and LLMs is **Planned**.
- **Recorded baseline (`eval/results.md`, 2026-11-20):** Vector-only Hit@8 `32.1%` (MRR `0.130`) vs. Hybrid RRF Hit@8 `69.6%` (MRR `0.307`), Citation correctness `100.0%`, Unanswerable refusal `100.0%` (`12/12`).

## Deployment

Contexta runs on a zero-cost PaaS topology:

| Service | Provider | Notes |
|---|---|---|
| Web (`apps/web`) | Vercel (`https://contexta0x.vercel.app`) | Linked via `.vercel/project.json`; proxies `/api/*` via `next.config.mjs` rewrites and `/api/auth/*` via Node route handler so cookies stay first-party. |
| API & Worker (`apps/api`) | Render (`https://contexta-api-k1hl.onrender.com`) | Express 5 ESM service + 2 in-process `PgQueue` workers; set `TRUST_PROXY=1`. |
| Database | Neon PostgreSQL (`pgvector`) | Connection URI in `DATABASE_URL`; run `pnpm --filter @contexta/api db:migrate:prod` before booting new code. |
| Cache & Rate Limits | Upstash Redis | `REDIS_URL` for distributed rate limits, daily quotas, and in-flight user locks. |
| Object Storage | Backblaze B2 (10 GB free) | Private S3-compatible bucket configured with `STORAGE_DRIVER=b2` and `B2_*` credentials. |

### Deployment steps & production checks

1. **Database:** Provision Neon Postgres with `pgvector`, run `pnpm --filter @contexta/shared build && pnpm --filter @contexta/api build && pnpm --filter @contexta/api db:migrate:prod`.
2. **Backend (Render):** Build command `pnpm install && pnpm --filter @contexta/shared build && pnpm --filter @contexta/api build`; start command `pnpm --filter @contexta/api start`. Required production env vars (`assertProductionSecrets`): `NODE_ENV=production`, `DATABASE_URL`, `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET`, `KEY_ENCRYPTION_SECRET`, `WEB_ORIGIN`, `GLOBAL_DAILY_QUESTION_CAP` (`> 0`), `TRUST_PROXY=1`, plus `REDIS_URL` and `B2_*` vars.
3. **Frontend (Vercel):** Deploy `apps/web` with `NEXT_PUBLIC_API_URL` pointing to the Render API origin and `NEXT_PUBLIC_APP_URL` set to the Vercel URL.
4. **Verify & Rollback:** Poll `GET /health` until `200 {"status":"ok"}`. To roll back application code, promote the previous deployment in Vercel/Render; Drizzle migrations (`0000`–`0005`) are additive where possible, and `0005` includes a down script in `apps/api/drizzle/down/`.

## Security

- **Authentication:** Better Auth (`scrypt` password hashing, `HttpOnly` cookies, `SameSite=None; Secure` in production, 32-domain disposable email blocklist, email verification gate on uploads/chat/search/voice).
- **BYOK Encryption & SSRF Defense:** User API keys are encrypted at rest with AES-256-GCM (32-byte `KEY_ENCRYPTION_SECRET` + AAD bound to `userId` and `provider`) and only `keyLast4` is returned after save. Custom `openai_compatible` base URLs are checked by `ssrf.ts` (HTTPS only in production, private/loopback/link-local/metadata IP ranges blocked, DNS answers validated, TCP socket pinned to the resolved IP, `redirect: 'error'`).
- **Uploads & Prompt Injection:** Files are checked by magic bytes (`%PDF`, `PK\x03\x04` with 50 MB zip-bomb scan, no null bytes for TXT) and stored under random UUID keys. Document text is escaped (`escapeDocumentTags`) and wrapped inside `<documents>` tags as untrusted data.
- **CORS, CSRF & Logging:** Strict `WEB_ORIGIN` CORS allowlist, Origin/Referer checks on mutating `/api/*` routes, per-IP and per-user rate limiters, and recursive field redaction in `lib/logger.ts`. Never commit `.env` files or log keys, passwords, tokens, or document text.

See [SECURITY.md](SECURITY.md) for vulnerability reporting and supported versions.

## Privacy and Data Handling

- **What is stored:** Account records, chats, messages, extracted `document_pages`, `chunks`, `document_summaries`, encrypted BYOK keys, and `usage_events` live in PostgreSQL; original uploaded files live in Backblaze B2 (or `./uploads` locally); demo history (`1h` TTL), rate-limit buckets, and locks live in Redis (or memory).
- **Free-tier disclosure:** First-time free-tier users must acknowledge `PRIVACY_NOTICE_TEXT` (`POST /api/me/privacy-ack`) stating that free-plan uploads and questions go to Google's Gemini API and should not contain confidential or sensitive data.
- **User export & deletion:** Authenticated users can export their metadata, chats, and messages via `GET /api/me/export` (never raw files or key ciphertext) and delete their account via `DELETE /api/me` (cascades DB rows, best-effort deletes stored files, and sends confirmation email).

## Performance and Limits

Authoritative product constants (`LIMITS`, `MAX_FILE_SIZE`, `MAX_PAGES`, `SESSION_TTL`, `DEFAULT_MODELS`) live in [packages/shared/src/limits.ts](packages/shared/src/limits.ts) and are imported across `apps/api` and `apps/web`:

- **Upload & Session Limits:** `MAX_FILE_SIZE = 10 MB` (`MAX_FILE_SIZE_MB = 10`), `MAX_PAGES = 60` (`MAX_PAGES_PER_DOC = 60`), `SESSION_TTL = 7 days` (`SESSION_TTL_DAYS = 7`).
- **Documents per Chat:** `MAX_DOCS_PER_CHAT_FREE = 5`, `MAX_DOCS_PER_CHAT_BYOK = 10` (currently subject to `MAX_DOCUMENTS_PER_USER = 5` total uploaded documents per user in `validation.ts`).
- **Quotas:** `FREE_QUESTIONS_PER_USER = 10`, `FREE_WEB_SEARCHES_PER_USER = 10`, `FREE_VOICE_SECONDS_CAP = 180`, `WEB_SEARCH_COST_IN_QUESTIONS = 1`, `DEMO_QUESTIONS_PER_IP_PER_DAY = 5`.
- **Context & History:** `MAX_CONTEXT_TOKENS_FREE = 120_000`, `MAX_CONTEXT_TOKENS_BYOK = 400_000`, `HISTORY_RECENT_MESSAGES = 8`, `SUMMARIZE_WHEN_MESSAGES_EXCEED = 14`.
- **Rate Limits:** `IP_RATE_LIMIT_PER_MINUTE = 20`, `SIGNUPS_PER_IP_PER_DAY = 5`, `UPLOADS_PER_USER_PER_DAY = 30`.
- **Bookmarks:** `BOOKMARKS_PER_USER = 50`, `BOOKMARKS_PER_CHAT = 20`, `BOOKMARK_NAME_MAX = 128`, `BOOKMARK_DESCRIPTION_MAX = 1048`.

**Known runtime bottlenecks:**

- Render free tier sleeps after inactivity (~30–50s cold start, handled in `client.ts` via `isWaking()`), `multer.memoryStorage` buffers uploads up to 10 MB in RAM on 512 MB hosts, and 2 ingestion workers run in-process.

## Observability

- **Implemented:** Custom structured JSON logger (`apps/api/src/lib/logger.ts`) with recursive secret redaction and 500-char string truncation; per-request UUID correlation via `x-request-id`; stateless `GET /health` endpoint; `pnpm --filter @contexta/api usage:report` and `db:orphans` CLI scripts.
- **Planned:** Error tracking (Sentry), OpenTelemetry / Prometheus metrics, and automated alerting.

## Troubleshooting and FAQ

- **Postgres / pgvector won't start locally:** Run `docker compose up -d` and wait for `pg_isready`. In `NODE_ENV=development`, if Postgres is unreachable, the API falls back to PGlite at `apps/api/.pglite-data` (without `pgvector`).
- **Google OAuth or login cookies fail in production:** Browser requests must hit same-origin `/api/auth/*` on Vercel so `apps/web/src/app/api/auth/[...path]/route.ts` preserves multi-value `Set-Cookie` headers and `Location` redirects; verify `NEXT_PUBLIC_API_URL`, `BETTER_AUTH_URL`, and `WEB_ORIGIN` match your deployed origins.
- **API feels hung on first request on Render:** Free-tier Render instances sleep after ~15 minutes of inactivity; `apps/web` shows a waking state while `/health` resumes (~30–50s).
- **Uploads return `403 EMAIL_NOT_VERIFIED` or `403 PRIVACY_ACK_REQUIRED`:** Verify the user's email (check console logs in dev when `RESEND_API_KEY` is unset) and accept the free-tier privacy notice (`POST /api/me/privacy-ack`).
- **Playwright tests fail during ingestion with `File not found in storage`:** Stop any background `pnpm dev` / `tsx watch` server before running `test:e2e`; `NODE_ENV=test` uses in-memory storage, so a separate dev worker polling the same Postgres `jobs` table will steal jobs and fail to read test files.

## Roadmap

- [x] Full-context multi-document chat (`FULL_CONTEXT_CHAT=1`) with `ANSWERED | PARTIAL | NOT_IN_DOC` status protocol and `[n]` citations
- [x] PDF, DOCX, TXT ingestion + Gemini Vision & Tesseract OCR scanned-PDF fallback + `PgQueue` workers
- [x] User-triggered web search (`GeminiGroundingStrategy` / `TavilyStrategy`) with separate ice-slate card
- [x] Better Auth (email/password, Google OAuth, verification, reset) + AES-256-GCM BYOK + SSRF protection
- [x] Quotas, Redis/memory rate limits, circuit breaker, demo mode, bookmarks, prompts/skills, and AssemblyAI voice STT
- [x] GitHub Actions CI workflow (`.github/workflows/ci.yml`) and MIT `LICENSE`
- [x] SQL HNSW vector index on `chunks.embedding` (`vector_cosine_ops`, reversible migration `0005`)
- [ ] `Dockerfile` for containerized API/worker deploys
- [ ] Streaming disk upload (`multer` replacement) and standalone ingestion worker + DLQ
- [ ] Cross-encoder reranking for `FULL_CONTEXT_CHAT=0`
- [ ] OpenAPI spec, Sentry/OTel observability, and live-provider `eval/` runner

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) for prerequisites, branch naming (`feat/...`, `fix/...`, `docs/...`), Conventional Commits, coding standards (`packages/shared/src/limits.ts`, Zod validation, thin routes), and the full PR verification checklist.

## Code of Conduct

This project follows the Contributor Covenant. See [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## Changelog

Release history and notable changes are tracked in [CHANGELOG.md](CHANGELOG.md).

## License

Licensed under the [MIT License](LICENSE). Copyright (c) 2026 Shobhit Sahani.

## Acknowledgements and Contact

- Built with Next.js, Express, Drizzle ORM, Better Auth, Vercel AI SDK, pgvector, and Tailwind CSS.
- **Maintainer / Contact:** `TODO` <!-- TODO: add maintainer name, GitHub handle, and contact link -->
