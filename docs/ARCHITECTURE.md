# Contexta Architecture

> **Status tags used throughout this document**
> - **Implemented**: present and active in the codebase today.
> - **Optional / Config-gated**: implemented in the codebase, enabled or swapped via environment flags or optional credentials.
> - **Planned**: documented gap or future enhancement; **not** implemented yet.

---

## 1. Overview and goals

Contexta is a document-grounded AI workspace where users upload PDF, DOCX, and TXT files and ask questions answered strictly from those documents. When the uploaded documents do not answer a question (`PARTIAL` or `NOT_IN_DOC`), the system refuses to hallucinate and lets the user explicitly click **Search the web** to fetch a separate, clearly labeled web answer card.

### Target users & v1 scope

| Dimension | Definition |
|---|---|
| Primary users | Individual knowledge workers, students, engineers, and analysts querying personal or project documents (single-user accounts; no teams or multi-tenant orgs in v1). |
| v1 core scope (**Implemented**) | Multi-document chats (`5` docs/chat free, `10` BYOK); full-context reading (`FULL_CONTEXT_CHAT=1`); PDF/DOCX/TXT ingestion with Gemini Vision + Tesseract OCR fallback; `STATUS: ANSWERED \| PARTIAL \| NOT_IN_DOC` protocol; explicit-click web search fallback (Gemini grounding or Tavily); BYOK (`gemini`, `openai`, `anthropic`, `openai_compatible`) with AES-256-GCM + SSRF pinning; Better Auth (email/password + Google OAuth); AssemblyAI voice STT; bookmarks, prompts, skills, light/dark themes; anonymous `/demo`. |
| Non-goals in v1 | Team workspaces/RBAC, multi-user document sharing, automatic background web search without user consent, billing/Stripe subscriptions, mobile native apps, audio/video/image file uploads. |
| Cost & hosting constraint | **$0/month free-tier ceiling** across all production services (Vercel Hobby, Render Free, Neon Free, Upstash Redis Free, Backblaze B2 Free, Resend Free, Google AI Studio Free). |

### Design for growth

- **Provider & store interfaces**: LLM adapters (`LLMProvider`), vector stores (`VectorStore`), storage drivers (`StorageService`), search strategies (`WebSearchStrategy`), quota/rate-limit stores (`QuotaStore`, `RateLimitStore`), and email senders (`EmailSender`) sit behind interfaces so free-tier providers can be swapped without rewriting routes.
- **Full-context today, hybrid RAG ready**: `document_pages` powers v1 full-context prompting while `chunks` (`vector(768)` + `tsvector`), `GeminiEmbedder`, and `Pinecone` are already built behind `FULL_CONTEXT_CHAT=0` and `VECTOR_STORE=pinecone` for larger corpora.

---

## 2. System context diagram

```mermaid
flowchart LR
    U["End User (Browser)"]
    DEMO["Anonymous Visitor (/demo)"]

    subgraph Contexta["Contexta Platform"]
        WEB["Contexta Web (Next.js 15 on Vercel)"]
        API["Contexta API & In-Process Worker (Express 5 on Render)"]
    end

    subgraph Data["Persistence & State"]
        PG["PostgreSQL + pgvector (Neon / Local PGlite)"]
        REDIS["Redis (Upstash / Memory Fallback)"]
        OBJ["Object Storage (Backblaze B2 / R2 / Local FS)"]
        PINE["Pinecone Serverless (Optional Vector Store)"]
    end

    subgraph External["External APIs"]
        GEMINI["Google Gemini API (Chat, Vision OCR, Embeddings, Search Grounding)"]
        BYOK["BYOK LLM Providers (OpenAI, Anthropic, OpenAI-Compatible)"]
        TAVILY["Tavily Search API"]
        GOOGLE_OAUTH["Google OAuth 2.0"]
        RESEND["Resend Email API"]
        AAI["AssemblyAI Streaming STT"]
    end

    U -->|"HTTPS / SSE /api/*"| WEB
    DEMO -->|"HTTPS / SSE /api/demo/*"| WEB
    U -.->|"WebSocket wss://streaming.assemblyai.com"| AAI
    WEB -->|"Next.js Rewrites + /api/auth Proxy"| API

    API -->|"Drizzle ORM (TCP/SSL)"| PG
    API -->|"ioredis (Rate Limits, Quotas, Demo History)"| REDIS
    API -->|"AWS SigV4 Fetch"| OBJ
    API -.->|"Optional VECTOR_STORE=pinecone"| PINE

    API -->|"HTTPS SSE / REST"| GEMINI
    API -->|"HTTPS SSE + SSRF-Pinned Fetch"| BYOK
    API -->|"HTTPS POST /search"| TAVILY
    API -->|"OAuth Callback / Token Exchange"| GOOGLE_OAUTH
    API -->|"HTTPS Email Delivery"| RESEND
    API -->|"GET /v3/token (Short-lived STT Token)"| AAI
```

---

## 3. High-Level Design (HLD)

### Component diagram

```mermaid
flowchart TB
    Browser["Browser Client (React 19 + AppProvider + SSE Parser)"]

    subgraph Vercel["apps/web (Next.js 15 App Router)"]
        Pages["App Routes ((auth), (app), /demo, Landing)"]
        AuthProxy["Route Handler /api/auth/[...path] (Node.js, force-dynamic)"]
        Rewrites["next.config.mjs Rewrites (/api/* except /api/auth/*)"]
    end

    subgraph Render["apps/api (Express 5 Node.js Process)"]
        SecurityMW["Helmet + CORS + Origin/Referer CSRF + requestId"]
        RateLimitMW["RateLimit Middleware (Redis Lua / Memory)"]
        BetterAuth["Better Auth Handler (/api/auth/*)"]
        Routes["Express Routers (chats, documents, messages, webSearch, bookmarks, settings, usage, voice, me, demo)"]
        QuotaSvc["QuotaService + Circuit Breaker + In-Flight Lock"]
        IngestSvc["Ingest Pipeline (pdf-parse, mammoth, iconv-lite, mupdf, Vision, Tesseract)"]
        Worker["PgQueue + 2 In-Process JobWorkers (SKIP LOCKED)"]
        RetrievalSvc["Full-Context Loader / Hybrid RRF Retrieval"]
        LlmGateway["LLM Registry + AES-256-GCM KeyStore + SSRF SafeFetch"]
        SearchSvc["Web Search Strategy (Gemini Grounding / Tavily + Privacy Guard)"]
        StorageSvc["StorageService (S3/B2/R2 SigV4, Local, Memory)"]
    end

    PG[("PostgreSQL / Neon")]
    REDIS[("Redis / Upstash")]
    B2[("Backblaze B2 / R2")]

    Browser --> Pages
    Pages -->|"Same-origin /api/auth/*"| AuthProxy
    Pages -->|"Same-origin /api/*"| Rewrites
    AuthProxy --> SecurityMW
    Rewrites --> SecurityMW

    SecurityMW --> RateLimitMW
    RateLimitMW --> BetterAuth
    RateLimitMW --> Routes

    BetterAuth --> PG
    Routes --> PG
    Routes --> QuotaSvc
    Routes --> RetrievalSvc
    Routes --> LlmGateway
    Routes --> SearchSvc
    Routes --> StorageSvc
    Routes -->|"Enqueue job"| Worker

    QuotaSvc --> REDIS
    QuotaSvc --> PG
    RateLimitMW --> REDIS
    Worker -->|"Poll & Lock"| PG
    Worker --> IngestSvc
    IngestSvc --> StorageSvc
    IngestSvc --> PG
    StorageSvc --> B2
```

### Component responsibilities

| Component | Status | Responsibility |
|---|---|---|
| `apps/web` App Router | **Implemented** | Renders landing page, auth pages, `/demo`, and authenticated workspace (`/dashboard`, `/documents`, `/prompts`, `/skills`, `/settings`); persists optimistic local state in `localStorage`. |
| `/api/auth/[...path]` + Rewrites | **Implemented** | Keeps auth and API calls same-origin on `contexta0x.vercel.app` so `HttpOnly` session cookies work without cross-site cookie loss; preserves multi-value `Set-Cookie` headers on OAuth 302 redirects. |
| Express API (`apps/api/src/app.ts`) | **Implemented** | Enforces Helmet, CORS, Origin/Referer CSRF check, per-IP/per-user rate limits, Better Auth session validation, Zod request validation, and SSE streaming. |
| `PgQueue` + `startIngestionWorkers` | **Implemented** | Runs 2 in-process `JobWorker` loops polling the `jobs` table via `FOR UPDATE SKIP LOCKED`, with 3 retries, exponential backoff, and boot recovery for crashed jobs. |
| Ingestion Engine (`services/ingest/*`) | **Implemented** | Parses PDF/DOCX/TXT, detects scanned PDFs (`>= 50%` pages `< 40` chars), runs Gemini Vision (10-page batches) with Tesseract OCR fallback, writes `document_pages`, optional `chunks`, and `document_summaries`. |
| Full-Context & Hybrid Retrieval | **Implemented** (`FULL_CONTEXT_CHAT=1` default) / **Optional** (`=0`) | Loads all `document_pages` into `<documents>` prompt by default; falls back to `pgvector`/Pinecone + Postgres FTS merged via RRF (`k=60`) when `FULL_CONTEXT_CHAT=0` or pages are missing. |
| LLM Gateway + BYOK Vault | **Implemented** | Streams answers from Gemini, OpenAI, Anthropic, or OpenAI-compatible endpoints; encrypts/decrypts user keys with AES-256-GCM + AAD; enforces SSRF DNS-pinning on custom URLs. |
| Web Search + Privacy Guard | **Implemented** | Explicit-click or explicit-intent web search via Gemini Search grounding or Tavily (`<= 200`-char query, rejects 40-char doc substrings); stores `web_answer` messages. |
| `QuotaService` + Circuit Breaker | **Implemented** | Atomically reserves/commits/refunds free questions (`10`/user), enforces `GLOBAL_DAILY_QUESTION_CAP` and `DEMO_DAILY_CAP`, holds 1 in-flight lock/user, opens circuit on 3 upstream `429`s. |
| HNSW Vector Index (`chunks_embedding_hnsw_idx`) | **Implemented** | Reversible Drizzle migration `0005_chunks_embedding_hnsw.sql` creates an HNSW cosine index (`vector_cosine_ops`) on `chunks.embedding`. |
| External BullMQ Worker / Reranker | **Planned** | Dedicated worker service and cross-encoder reranker are not yet built. |

### Sequence diagrams

#### (a) Signup, login, Google OAuth, email verification & password reset

```mermaid
sequenceDiagram
    actor User
    participant Web as "Next.js Web + /api/auth Proxy"
    participant Auth as "Better Auth (/api/auth/*)"
    participant DB as "PostgreSQL (user, session, account, verification)"
    participant Email as "ResendEmailSender / ConsoleEmailSender"

    Note over User,Email: Email + Password Signup & Verification
    User->>Web: POST /api/auth/sign-up/email {email, password, name}
    Web->>Auth: Proxy request (rate limit: 30/min + 5/day per IP)
    Auth->>Auth: databaseHooks.user.create.before checks disposableEmails.ts
    Auth->>DB: Insert user (scrypt password in account) + verification token
    Auth->>Email: Send verification link (1h TTL, single-use)
    Auth-->>Web: 200 {user, session} (emailVerified=false)

    User->>Web: Click link -> GET /api/auth/verify-email?token=...
    Web->>Auth: Proxy verification
    Auth->>DB: Mark user.emailVerified = true, delete token
    Auth-->>Web: 302 redirect /verify

    Note over User,Email: Google OAuth Login
    User->>Web: GET /api/auth/sign-in/social?provider=google
    Web->>Auth: Proxy with x-forwarded-host/proto
    Auth-->>User: 302 Redirect to Google OAuth consent
    User->>Web: Callback GET /api/auth/callback/google
    Web->>Auth: Proxy callback
    Auth->>DB: Upsert user + account + session
    Auth-->>Web: 302 + Set-Cookie (HttpOnly, SameSite=None in prod)

    Note over User,Email: Password Reset
    User->>Web: POST /api/auth/forget-password {email}
    Web->>Auth: Proxy request
    Auth->>Email: Send reset token URL (always returns 200)
    User->>Web: POST /api/auth/reset-password {token, newPassword}
    Auth->>DB: Update scrypt hash, revoke existing sessions
```

#### (b) Upload & asynchronous ingestion (PDF / DOCX / TXT + Vision & OCR fallback)

```mermaid
sequenceDiagram
    actor User
    participant API as "POST /api/documents"
    participant Storage as "StorageService (B2 / R2 / Local)"
    participant DB as "PostgreSQL (documents, jobs, document_pages, chunks)"
    participant Worker as "PgQueue JobWorker (2 in-process)"
    participant Vision as "GeminiVisionTranscriber / TesseractOcrEngine"
    participant Embed as "GeminiEmbedder / Pinecone (Optional)"

    User->>API: multipart/form-data file (<=10MB multer)
    API->>DB: Check privacyConsentAt (403 PRIVACY_ACK_REQUIRED if free & unset) & doc count (<5)
    API->>API: validateUpload(): extension + magic bytes (%PDF / PK zip-bomb <=50MB / no NUL)
    API->>Storage: upload("documents/{docId}/{uuid}", buffer, mime)
    API->>DB: Insert documents (status="uploaded") + jobs (status="queued")
    API-->>User: 201 {id, status: "uploaded"}

    loop Poll every 1s (FOR UPDATE SKIP LOCKED)
        Worker->>DB: claimNextJob() -> status="processing"
        Worker->>Storage: download(storageKey)
        alt PDF file
            Worker->>Worker: parsePdfText() via pdf-parse + isCorruptedPdfText()
            alt Scanned PDF (emptyPages/pageCount >= 0.5, <40 chars)
                Worker->>Vision: MuPDF extract 10-page batches -> Gemini Vision
                alt Vision fails or unconfigured
                    Vision->>Vision: MuPDF rasterize 200 DPI -> Tesseract OCR
                end
            end
        else DOCX or TXT
            Worker->>Worker: mammoth (DOCX) or iconv-lite/TextDecoder (TXT) -> 3000-char pages
        end
        Worker->>Worker: Check <=60 pages & chat token limit (120k free / 400k BYOK)
        opt EMBEDDING_API_KEY configured
            Worker->>Embed: chunkDocument (600 tok, 80 overlap) -> embedBatch(64)
            opt VECTOR_STORE=pinecone
                Worker->>Embed: upsertDocumentChunks(namespace, docId, vectors)
            end
        end
        Worker->>DB: Transaction: insert document_pages (+ chunks), update documents status="ready"
        Worker->>DB: Optional generateAndStoreSummary() -> document_summaries
        Worker->>DB: completeJob(jobId) -> status="done"
    end
```

#### (c) Chat query (full-context default vs `FULL_CONTEXT_CHAT=0` hybrid RAG)

```mermaid
sequenceDiagram
    actor User
    participant API as "POST /api/chats/:id/messages"
    participant Quota as "QuotaService (Redis + PG)"
    participant DB as "PostgreSQL"
    participant Ret as "Retrieval / Full-Context"
    participant LLM as "LLMProvider (Gemini/OpenAI/Anthropic/Compat)"
    participant Sum as "maybeSummarizeChat"

    User->>API: {content} (verified user, 20/min IP + 120/min user)
    API->>DB: Resolve key (llm_keys -> provider_keys -> server FREE_CHAT_API_KEY)
    API->>Quota: acquireInFlight(userId) -> reserve(kind="question")
    API->>DB: Save user message; auto-title chat on first message
    API->>API: detectSummaryIntent(content)

    alt Summary intent & document_summaries exist
        Ret->>DB: Load document_summaries
    else FULL_CONTEXT_CHAT=1 & all docs have document_pages (Default)
        Ret->>DB: Load all document_pages for linked documents
    else FULL_CONTEXT_CHAT=0 or legacy doc missing pages
        Ret->>Ret: buildRetrievalQuery(content, history) -> GeminiEmbedder.embed()
        Ret->>DB: Parallel pgvector/Pinecone vectorSearch + Postgres FTS -> RRF (k=60, topK=8)
    end

    API->>LLM: buildMessages() (escaped documents XML block) -> stream()
    API-->>User: SSE init + : keep-alive every 15s
    LLM-->>API: First line "STATUS: ANSWERED | PARTIAL | NOT_IN_DOC"
    API-->>User: event: status {tag}
    loop Stream tokens
        LLM-->>API: text chunks
        API-->>User: event: delta {delta, text}
    end
    API->>DB: Save assistant message (kind=doc_answer|not_in_doc, sources)
    API->>Quota: commit() + releaseInFlight()
    API-->>User: event: sources + event: usage + event: done {messageId, offerWebSearch}
    API-)Sum: Async post-answer check (>14 msgs since summary -> summarize keeping 8 recent)
```

#### (d) Summarize whole document flow

```mermaid
sequenceDiagram
    actor User
    participant API as "POST /api/documents/:id/summary"
    participant DB as "PostgreSQL (documents, document_pages, document_summaries)"
    participant Storage as "StorageService"
    participant LLM as "LLMProvider / buildExtractiveSummary"

    User->>API: POST /api/documents/:id/summary
    API->>DB: Verify ownership & document.status == "ready"
    alt summaryStatus == "ready"
        API->>DB: getStoredSummary(docId) from document_summaries (level 0 & 1)
        API-->>User: 200 {overview, keyPoints, sections}
    else Not cached yet
        API->>DB: Read document_pages (fallback: download & parse from Storage)
        API->>API: resolveSummaryCredentials() (BYOK -> mock -> FREE_CHAT -> SERVER_GEMINI)
        alt LLM credentials available
            API->>LLM: stream(SUMMARY_PROMPT, <=200k chars) -> extractJsonFromLlmOutput()
            API->>DB: Replace rows in document_summaries, set summaryStatus="ready"
        else No LLM key
            API->>API: buildExtractiveSummary(pages) (non-persisted fallback)
        end
        API-->>User: 200 {overview, keyPoints, sections}
    end
```

#### (e) Not-in-document -> explicit click -> web search fallback

```mermaid
sequenceDiagram
    actor User
    participant UI as "ChatMessage + WebAnswerCard"
    participant API as "POST /api/messages/:id/web-search"
    participant Quota as "QuotaService + getWebSearchUsage"
    participant Guard as "assertSearchQuerySafe (privacy.ts)"
    participant Search as "GeminiGroundingStrategy / TavilyStrategy"
    participant DB as "PostgreSQL (messages)"

    Note over UI: Doc answer arrived with statusTag = NOT_IN_DOC or PARTIAL
    UI-->>User: Plainly states missing from doc + "Search the web (uses 1 question)" button
    User->>API: Clicks button -> POST /api/messages/:id/web-search
    API->>DB: Check message.kind == "not_in_doc" & ownership
    alt Existing child web_answer found
        API-->>UI: Replay saved SSE (delta, web_sources, done) without charging
    else First search
        API->>Quota: Check Tavily BYOK or <=10 free searches; reserve("web_search")
        alt Provider is Gemini (no user Tavily key)
            API->>Search: GeminiGroundingStrategy (question + last 4 turns, google_search tool)
            opt Grounding fails before yielding & TAVILY_API_KEY set
                Search->>Guard: FallbackWebSearchStrategy -> Tavily
            end
        else Non-Gemini or user Tavily key
            Search->>Search: LLM generates standalone query (QUERY_WRITER_PROMPT)
            Search->>Guard: Reject >200 chars or 40-char normalized match in doc texts
            Search->>Search: POST https://api.tavily.com/search (basic, <=5 results)
            Search->>Search: LLM synthesizes answer from results only (WEB_SEARCH_PROMPT)
        end
        API->>DB: Save message (kind="web_answer", parentMessageId, sources=webSources)
        API->>Quota: commit() (charges 1 question for server-key users)
        API-->>UI: SSE delta -> web_sources -> usage -> done
        UI-->>User: Render separate ice-slate card ("From the web, not your document")
    end
```

#### (f) Free tier -> quota reservation & circuit breaker -> exhaustion -> BYOK switch

```mermaid
sequenceDiagram
    actor User
    participant API as "Messages / Settings Router"
    participant Quota as "QuotaService (Redis + PG)"
    participant KeyStore as "AES-256-GCM KeyStore (llm_keys)"
    participant SSRF as "assertSafeBaseUrl + createSafeFetch"
    participant Ext as "User's BYOK Provider"

    User->>API: Ask question (no BYOK key)
    API->>Quota: reserve(keySource="server")
    alt Circuit open (>=3 upstream 429s in 60s) or globalDailyCap exceeded
        Quota-->>API: 503 SERVER_BUSY_TRY_BYOK
        API-->>User: Prompt to add BYOK key
    else user.freeQuestionsUsed >= 10
        Quota-->>API: 402 QUOTA_EXHAUSTED_BYOK_REQUIRED
        API-->>User: Opens API Key dialog
    end

    User->>API: PUT /api/settings/llm-key {provider, model, apiKey, baseUrl?}
    alt provider == "openai_compatible"
        API->>SSRF: assertSafeBaseUrl (HTTPS, public DNS, no private/metadata IPs)
        API->>SSRF: GET {baseUrl}/models (pinned IP, redirect: error)
    else Built-in provider
        API->>Ext: HttpProviderValidator read-only /models check
    end
    API->>KeyStore: encryptProviderKey(AES-256-GCM, 12B IV, 16B tag, AAD=userId:provider)
    API->>KeyStore: Save ciphertext + keyLast4 in llm_keys
    API-->>User: 201 {key: {provider, model, baseUrl, keyLast4, ...}} (plaintext never returned)

    User->>API: Next question -> QuotaService skips free & global caps (keySource="byok")
```

### Technology choices

| Layer | Chosen technology | Alternatives considered | Why chosen / why alternatives rejected |
|---|---|---|---|
| Web Framework | Next.js 15 App Router + React 19 | Vite SPA, Remix | SSR for SEO landing/legal pages, zero-config Vercel deploy, built-in `/api/auth/[...path]` Node proxy & edge rewrites to share cookie origin. |
| API Framework | Express 5 (TypeScript ESM) | Fastify, NestJS, Next.js API routes only | Long-lived SSE streaming + background worker loop cannot run reliably in serverless Next.js functions; Express 5 gives simple middleware composition and low RAM overhead. |
| Auth | Better Auth (`scrypt` + DB sessions) | Custom JWT + Argon2id, Auth0/Clerk | Built-in Drizzle adapter, email verification, password reset, Google OAuth, and session revocation without third-party auth vendor lock-in or per-MAU fees. |
| Database & Vector | PostgreSQL 16 (`pgvector`) + Drizzle ORM | MongoDB, SQLite, Supabase SDK | Single relational + vector engine (`Neon` free tier), SQL transactions for atomic quota & ingestion commits, type-safe Drizzle queries. |
| Optional External Vector | Pinecone Serverless (`VECTOR_STORE=pinecone`) | Qdrant Cloud, Weaviate | Optional zero-storage offload of `768`-dim vectors when `FULL_CONTEXT_CHAT=0`; chunk text stays in Postgres. |
| Background Queue | Custom `PgQueue` (`jobs` table + `SKIP LOCKED`) | BullMQ + Redis, SQS, Inngest | Avoids burning Upstash Redis free daily command limits on 1s worker polling and eliminates a separate worker container on $0 hosting. |
| LLM SDK & Providers | Custom `LLMProvider` adapters + `@ai-sdk/*` (`ai` v7) | LangChain.js | Lightweight streaming with zero framework bloat; `@ai-sdk/google` powers Vision PDF parts and `@ai-sdk/openai` powers SSRF-pinned `openai_compatible`. |
| Search Fallback | Gemini Google Search Grounding + Tavily | SerpAPI, Brave Search, Bing | Gemini grounding works directly on Gemini models; Tavily provides clean snippets and 1,000 free monthly searches for OpenAI/Anthropic/BYOK. |
| Object Storage | Backblaze B2 / Cloudflare R2 via custom SigV4 `fetch` | `@aws-sdk/client-s3` | Zero heavy AWS SDK dependency (~80 lines of SigV4 signing) supporting B2 (10 GB free, no credit card), R2, and local `./uploads` seamlessly. |
| Caching / Rate Limits | Upstash Redis (`ioredis`) with In-Memory fallback | Memcached, Postgres-only rate limit | Atomic Lua fixed-window counters, `SET NX PX` in-flight locks, and TTL demo transcripts; graceful in-memory fallback for zero-setup dev/test. |

### Scalability plan (free tier vs growth)

| Bottleneck on $0 tier | Current state (Now / Free) | 10x scale | 100x scale |
|---|---|---|---|
| **Render Free Web Service** | 512 MB RAM, sleeps after 15 min idle (cold start handled by `isWaking()`), 2 in-process workers, `multer.memoryStorage` (10 MB upload buffered in RAM). | Upgrade to paid always-on API tier; stream uploads to disk/presigned B2 URLs instead of RAM buffering. | Autoscale stateless API pods behind load balancer; extract ingestion workers to a dedicated worker pool. |
| **Neon Free Postgres** | 0.5 GB storage; `document_pages` + `chunks` (with HNSW index) share DB. | Partition/archive old `usage_events`; rely on `FULL_CONTEXT_CHAT=0` HNSW index for large corpora. | Read replicas for chat history/retrieval; offload vectors to Pinecone or dedicated pgvector node. |
| **Upstash Redis Free** | Fixed-window rate limit + quota counters + demo TTL history; PgQueue kept in Postgres to save Redis commands. | Enable BullMQ or Redis Streams for push-based ingestion jobs instead of 1s Postgres polling. | Clustered Redis for distributed rate limiting, locks, and semantic/summary caching. |
| **LLM Context & Rate Limits** | Server Gemini key capped via `GLOBAL_DAILY_QUESTION_CAP` + circuit breaker; `120k`/`400k` context token caps. | Multiple server API keys with round-robin/health routing; prompt-caching headers for repeated document turns. | Hybrid RAG default (`FULL_CONTEXT_CHAT=0`) + cross-encoder reranking for massive (>60 page / >400k token) doc sets. |

---

## 4. Low-Level Design (LLD)

### Repo layout and module boundaries

```text
Contexta/
├── apps/
│   ├── api/                 # Express 5 API + PgQueue worker
│   │   ├── drizzle/         # SQL migrations (0000..0005) + down/ + snapshots
│   │   └── src/
│   │       ├── app.ts       # Middleware, CORS/CSRF, route mounting
│   │       ├── index.ts     # Boot, PGlite dev fallback, demo seed, worker start
│   │       ├── auth/        # Better Auth config, Resend/console email, disposable blocklist
│   │       ├── config/      # Zod env validation + production secret assertions
│   │       ├── db/          # Drizzle client, schema.ts, migrate, PGlite fallback, repositories
│   │       ├── lib/         # AppError, JSON logger+redact, token estimator, Zod validate
│   │       ├── middleware/  # requireAuth, requireVerified, Redis/memory rateLimit, requestId
│   │       ├── queue/       # JobQueue interface + PgQueue/JobWorker (SKIP LOCKED)
│   │       ├── routes/      # Thin HTTP/SSE controllers (chats, documents, messages, webSearch, bookmarks, settings, usage, voice, me, demo)
│   │       ├── scripts/     # orphans.ts, usage-report.ts
│   │       └── services/    # Business logic: ingest/, ingestion/, retrieval/, llm/, search/, vector/, voice/, quota/, demo/, chatSummary/, storage.ts, keys.ts, usage.ts
│   └── web/                 # Next.js 15 App Router frontend
│       ├── e2e/             # Playwright specs (auth, demo, journey, a11y, theme)
│       ├── scripts/         # contrast.mjs (52 pairs), lighthouse.mjs
│       └── src/
│           ├── app/         # Route groups: (auth), (app), /demo, /api/auth/[...path], globals.css, landing.css
│           ├── components/  # workspace/, chat/, documents/, dialogs/, landing/, ui/, sidebar.tsx
│           ├── context/     # AppProvider (chats, documents, bookmarks)
│           └── lib/         # API clients, SSE parser, session-guard, storage, preferences, voice-stream
├── packages/
│   └── shared/              # @contexta/shared: LIMITS, ERROR_CODES, Zod schemas, API_ROUTES, StreamEventSchema
├── eval/                    # Offline RAG eval harness (run-eval.ts, 68 questions, summary-checks, 7 docs)
├── docs/                    # ARCHITECTURE.md, api.md, decisions.md, ui-spec.md, ui-analysis.md
├── plan.md                  # UI/UX revamp orchestration plan
└── LICENSE                  # MIT License
```

**Layering rule**: `routes/*` handle HTTP/SSE parsing, auth context extraction, and calling `services/*`; `services/*` hold domain logic and external adapters; `db/` (`schema.ts`, `repositories/`) owns Drizzle queries (older routes still execute typed Drizzle queries directly via injected DB wrappers such as `createDrizzleMessagesDB`, `createDrizzleWebSearchDB`, `createDrizzleRetrievalDB`).

### Database design

```mermaid
erDiagram
    user ||--o{ session : "has"
    user ||--o{ account : "has"
    user ||--o{ documents : "owns"
    user ||--o{ chats : "owns"
    user ||--o{ bookmarks : "owns"
    user ||--o{ provider_keys : "stores"
    user ||--o{ llm_keys : "stores"
    user ||--o| usage : "tracks"
    user ||--o{ usage_events : "logs"

    documents ||--o{ document_pages : "contains"
    documents ||--o{ chunks : "splits into"
    documents ||--o{ jobs : "queued in"
    documents ||--o{ document_summaries : "summarized by"
    documents ||--o{ chat_documents : "linked via"

    chats ||--o{ chat_documents : "links"
    chats ||--o{ chat_bookmarks : "tagged by"
    chats ||--o{ messages : "contains"

    bookmarks ||--o{ chat_bookmarks : "tags"
    messages ||--o{ messages : "parent_message_id"

    user {
        uuid id PK
        text email UK
        boolean email_verified
        timestamptz privacy_consent_at
        int free_questions_used
        boolean is_active
    }
    documents {
        uuid id PK
        uuid user_id FK
        text name
        text mime
        int size_bytes
        text storage_key
        text status
        int page_count
        text extraction_method
        int token_estimate
        boolean is_demo
        text summary_status
    }
    document_pages {
        uuid id PK
        uuid document_id FK
        int page_number
        text text
        int token_estimate
    }
    chunks {
        uuid id PK
        uuid document_id FK
        uuid user_id
        int chunk_index
        int page
        text content
        int token_count
        vector_768 embedding
    }
    jobs {
        uuid id PK
        uuid document_id FK
        int attempts
        text status
        timestamptz locked_at
        timestamptz run_at
    }
    chats {
        uuid id PK
        uuid user_id FK
        text title
        boolean pinned
        timestamptz pinned_at
        text summary
        uuid summary_upto_message_id
    }
    messages {
        uuid id PK
        uuid chat_id FK
        text role
        text kind
        text status_tag
        uuid parent_message_id FK
        text content
        jsonb sources
        int tokens_in
        int tokens_out
    }
    llm_keys {
        uuid id PK
        uuid user_id FK
        text provider
        text model
        text base_url
        bytea key_ciphertext
        bytea key_iv
        bytea key_tag
        text key_last4
        boolean is_active
    }
```

#### Table inventory (all 19 tables in `apps/api/src/db/schema.ts`)

Extension in `0000_productive_zaladane.sql`: `CREATE EXTENSION IF NOT EXISTS vector;`.

| Table | Primary Key | Key Columns & Types | Foreign Keys (`onDelete`) | Indexes & Constraints |
|---|---|---|---|---|
| `user` | `id` (`uuid`) | `email` (`text`), `name`, `email_verified` (`boolean`), `image`, `privacy_consent_at` (`timestamptz`), `privacy_version`, `free_questions_used` (`integer` def `0`), `is_active` (`boolean` def `true`), `created_at`, `updated_at` | — | `UNIQUE(email)` |
| `session` | `id` (`text`) | `user_id` (`uuid`), `token` (`text`), `expires_at` (`timestamptz`), `ip_address`, `user_agent`, `created_at`, `updated_at` | `user_id -> user.id` (`cascade`) | `UNIQUE(token)` |
| `account` | `id` (`text`) | `user_id` (`uuid`), `account_id`, `provider_id`, `access_token`, `refresh_token`, `id_token`, `access_token_expires_at`, `refresh_token_expires_at`, `scope`, `password` (`scrypt`), `created_at`, `updated_at` | `user_id -> user.id` (`cascade`) | PK `id` |
| `verification` | `id` (`text`) | `identifier`, `value`, `expires_at` (`timestamptz`), `created_at`, `updated_at` | — | PK `id` |
| `documents` | `id` (`uuid`) | `user_id` (`uuid`), `name`, `mime`, `size_bytes` (`integer`), `storage_key`, `status` (def `'queued'`), `error`, `error_code`, `page_count` (`integer`), `extraction_method`, `token_estimate` (`integer`), `is_demo` (`boolean`), `summary_status` (def `'pending'`), `created_at`, `updated_at` | `user_id -> user.id` (`cascade`) | PK `id` |
| `document_pages` | `id` (`uuid`) | `document_id` (`uuid`), `page_number` (`integer`), `text`, `token_estimate` (`integer` def `0`) | `document_id -> documents.id` (`cascade`) | Unique `document_pages_doc_page_idx(document_id, page_number)` |
| `chunks` | `id` (`uuid`) | `document_id` (`uuid`), `user_id` (`uuid`), `chunk_index` (`integer`), `page` (`integer` def `1`), `content`, `token_count` (`integer`), `embedding` (`vector(768)`) | `document_id -> documents.id` (`cascade`) | B-tree `chunks_doc_idx(document_id)`, `chunks_user_id_idx(user_id)`; HNSW `chunks_embedding_hnsw_idx(embedding vector_cosine_ops)` (migration `0005`). |
| `jobs` | `id` (`uuid`) | `document_id` (`uuid`), `attempts` (`integer` def `0`), `status` (def `'queued'`), `locked_at` (`timestamptz`), `last_error`, `run_at` (`timestamptz`), `created_at` | `document_id -> documents.id` (`cascade`) | `jobs_status_run_at_idx(status, run_at)`, `jobs_doc_idx(document_id)` |
| `document_summaries` | `id` (`uuid`) | `document_id` (`uuid`), `level` (`integer`), `ordinal` (`integer` def `0`), `title`, `page_start` (`integer`), `page_end` (`integer`), `text`, `created_at` | `document_id -> documents.id` (`cascade`) | `doc_summaries_doc_idx(document_id)` |
| `chats` | `id` (`uuid`) | `user_id` (`uuid`), `title`, `pinned` (`boolean`), `pinned_at` (`timestamptz`), `summary`, `summary_upto_message_id` (`uuid`), `created_at`, `updated_at` | `user_id -> user.id` (`cascade`) | `chats_user_id_idx(user_id)` |
| `chat_documents` | `(chat_id, document_id)` | `chat_id` (`uuid`), `document_id` (`uuid`) | `chat_id -> chats.id` (`cascade`), `document_id -> documents.id` (`cascade`) | Composite PK |
| `bookmarks` | `id` (`uuid`) | `user_id` (`uuid`), `name`, `description` (def `''`), `position` (`integer` def `0`), `created_at`, `updated_at` | `user_id -> user.id` (`cascade`) | Unique `bookmarks_user_name_idx(user_id, name)`, `bookmarks_user_position_idx(user_id, position)` |
| `chat_bookmarks` | `(chat_id, bookmark_id)` | `chat_id` (`uuid`), `bookmark_id` (`uuid`) | `chat_id -> chats.id` (`cascade`), `bookmark_id -> bookmarks.id` (`cascade`) | Composite PK, `chat_bookmarks_bookmark_idx(bookmark_id)` |
| `messages` | `id` (`uuid`) | `chat_id` (`uuid`), `role`, `kind`, `status_tag`, `parent_message_id` (`uuid`), `content`, `sources` (`jsonb`), `provider`, `model`, `key_source`, `counted_as_question` (`boolean`), `prompt_version`, `tokens_in` (`integer`), `tokens_out` (`integer`), `used_free_budget` (`boolean`), `created_at` | `chat_id -> chats.id` (`cascade`), `parent_message_id -> messages.id` (`set null`) | `messages_chat_id_idx(chat_id)` |
| `provider_keys` | `id` (`uuid`) | `user_id` (`uuid`), `provider` (legacy LLM + active `'assemblyai'`, `'tavily'`), `ciphertext` (`bytea`), `iv` (`bytea`), `auth_tag` (`bytea`), `created_at`, `updated_at` | `user_id -> user.id` (`cascade`) | Unique `provider_keys_user_provider_idx(user_id, provider)` |
| `llm_keys` | `id` (`uuid`) | `user_id` (`uuid`), `provider`, `base_url`, `model`, `key_ciphertext` (`bytea`), `key_iv` (`bytea`), `key_tag` (`bytea`), `key_last4`, `is_active` (`boolean`), `created_at`, `last_used_at` | `user_id -> user.id` (`cascade`) | Unique `llm_keys_user_provider_idx(user_id, provider)` (migration `0004`) |
| `usage` | `user_id` (`uuid`) | `free_tokens_used` (`integer` def `0`), `updated_at` | `user_id -> user.id` (`cascade`) | PK `user_id` |
| `usage_events` | `id` (`uuid`) | `user_id` (`uuid`), `anon_id`, `kind`, `provider`, `model`, `tokens_in` (`integer`), `tokens_out` (`integer`), `key_source`, `created_at` | `user_id -> user.id` (`cascade`) | `usage_events_user_created_idx(user_id, created_at)`, `usage_events_kind_created_idx(kind, created_at)` |
| `global_usage_daily` | `day` (`date`) | `questions` (`integer` def `0`), `tokens` (`bigint` def `0`), `updated_at` | — | PK `day` |

### API design

- **Base path & versioning**: Mounted at `/api/*` (plus `GET /health` at root). No `/v1` path versioning is used.
- **Error response shape**:
  ```json
  { "error": { "code": "ERROR_CODE", "message": "Human readable.", "requestId": "uuid" } }
  ```
  (`createErrorHandler` and `notFoundHandler` include `requestId`; inline route checks in `documents`/`messages` emit `{ error: { code, message } }`).
- **Pagination**: `GET /api/chats` uses base64url cursor pagination (`{ updatedAt, id }`, `limit` 1–100 default 30, returning `nextCursor`). Pinned chats appear on page 1 only (`pinned DESC, pinnedAt DESC, updatedAt DESC`).

| Group | Endpoints | Middleware & Rate Limits | Request / Response Notes |
|---|---|---|---|
| **Health & Test** | `GET /health`<br>`GET /api/test/last-email` (`NODE_ENV==='test'`) | Public | `200 { status: "ok" }` |
| **Auth** | `ALL /api/auth/*splat` (Better Auth) | `auth-ip`: 30/min/IP; `auth-signup-ip` on `/sign-up`: 5/day/IP | Sign-up, sign-in, sign-out, session, verify-email, forget/reset-password, Google OAuth |
| **Account (`/api/me`)** | `GET /api/me`<br>`POST /api/me/privacy-ack`<br>`GET /api/me/export`<br>`DELETE /api/me` | `requireAuth` | Profile + `PRIVACY_NOTICE_VERSION`; JSON export (`contexta-export.json`); password/email-confirmed cascade delete |
| **Documents (`/api/documents`)** | `POST /api/documents` (`multipart/form-data`)<br>`GET /api/documents`, `GET /api/documents/:id`<br>`DELETE /api/documents/:id`, `POST /api/documents/:id/retry`<br>`GET/POST /api/documents/:id/summary` | `requireAuth` + `requireVerified` + `documents`: 30/day/user | `POST /` checks `privacyConsentAt` (`403 PRIVACY_ACK_REQUIRED`), `MAX_DOCUMENTS_PER_USER=5`, 10 MB multer cap -> `201 { id, status: "uploaded" }` |
| **Chats (`/api/chats`)** | `POST /api/chats`, `GET /api/chats`, `GET /api/chats/:id`<br>`PATCH /api/chats/:id`, `DELETE /api/chats/:id`<br>`GET/POST/DELETE /api/chats/:id/documents`<br>`PUT /api/chats/:id/bookmarks`<br>`GET /api/chats/:id/messages` | `requireAuth` + `chats`: 120/min/user | User-scoped (`404` on foreign chat); `POST /:id/documents` enforces 5 free / 10 BYOK; `DELETE /:id` deletes unshared docs/files |
| **Messages & Web Search** | `POST /api/chats/:id/messages`<br>`POST /api/messages/:id/web-search`<br>`POST /api/chats/:id/web-search` | `requireAuth` + `requireVerified` + `llm-ip` (20/min/IP) + `messages` (120/min/user) | SSE stream (`text/event-stream`, `X-Accel-Buffering: no`, `: keep-alive` every 15s) |
| **Bookmarks (`/api/bookmarks`)** | `GET/POST /api/bookmarks`, `PATCH/DELETE /api/bookmarks/:id` | `requireAuth` + `chats`: 120/min/user | Unique name per user (`BOOKMARK_NAME_TAKEN`), max 50/user, 20/chat |
| **Settings (`/api/settings`)** | `POST /llm-key/test`, `PUT/GET/DELETE /llm-key`, `GET /llm-models`<br>`PUT/GET/DELETE /provider-key` (legacy)<br>`GET/PUT/DELETE /voice-key`, `GET/PUT/DELETE /web-search-key` | `requireAuth` + `settings`: 20/min/user | Validates external keys before AES-256-GCM save; returns metadata (`keyLast4`) only |
| **Usage & Voice** | `GET /api/usage`, `GET /api/web-search/usage`<br>`GET/POST /api/voice/usage`, `POST /api/voice/token` | `requireAuth` + `usage`: 60/min/user (`/api/voice` also requires `requireVerified`) | Token + question quota status; AssemblyAI streaming token (`10`–`600`s TTL) |
| **Demo (`/api/demo`)** | `POST/GET/DELETE /api/demo/session`<br>`POST /api/demo/messages` | Public + `demo` (20/min/IP) + signed `contexta_demo` cookie | Uses seeded handbook `00000000-0000-4000-8000-000000000001`; Redis/memory transcript (1h TTL); `offerWebSearch: false` |

#### SSE event contract (`StreamEventSchema`)

| Event name | Payload (`data: <JSON>`) | Notes |
|---|---|---|
| `status` | `{"type":"status","tag":"ANSWERED" \| "PARTIAL" \| "NOT_IN_DOC"}` | Parsed from buffered first line before any `delta` reaches the client. |
| `delta` | `{"type":"delta","delta":"...","text":"..."}` | Streamed text token chunk. |
| `sources` | `{"type":"sources","sources":[{n,documentId,fileName,page,snippet}]}` | Emitted on doc answers when `sources` exist; suppressed on `NOT_IN_DOC`. |
| `web_sources` | `{"type":"web_sources","items":[{title,url,snippet?}]}` | Emitted on web search answers (capped at 5 HTTP/HTTPS URLs). |
| `usage` | `{"type":"usage","tokensIn":number,"tokensOut":number}` | Provider-reported token counts. |
| `done` | `{"type":"done","messageId?":"uuid","freeQuestionsRemaining?":number,"offerWebSearch?":boolean}` | Final event; `offerWebSearch` is `true` for `PARTIAL`/`NOT_IN_DOC` in authenticated chats. |
| `error` | `{"type":"error","code":"...","message":"..."}` | Stream-level error after headers sent (redacted via `redactLlmError`). |

### Ingestion pipeline

1. **Upload validation (`services/ingestion/validation.ts`)**: Checks extension (`.pdf`, `.docx`, `.txt`), file size (`<= MAX_FILE_SIZE` = `10 MB` from `@contexta/shared`, enforced in `multer` & `validateUpload`), magic bytes (`%PDF` within first 1024 bytes, `PK\x03\x04` for DOCX, zero-null-byte check on first 1024 bytes for TXT), and DOCX zip-bomb protection (`validateDocxDecompressedSize` scans ZIP local headers & central directory, cap `50 MB`).
2. **Parsing (`services/ingest/*`)**:
   - **PDF (`pdf.ts`)**: Extracts text per page via `pdf-parse` (`PDFParse`); `isCorruptedPdfText` flags pages where `>15%` of non-whitespace chars are `\uFFFD` or Private Use Area glyphs (`\uE000–\uF8FF`).
   - **Scan detection & Vision/OCR (`pdf.ts`, `vision.ts`, `ocr.ts`)**: A PDF is treated as scanned when `emptyPages / pageCount >= LIMITS.SCANNED_PAGE_RATIO_THRESHOLD` (`0.5`, where empty means `< 40` chars). `GeminiVisionTranscriber` splits the PDF into 10-page sub-PDFs via `mupdf` (`extractPdfPages`), sends `application/pdf` parts to Gemini (`SERVER_GEMINI_MODEL`), parses `===PAGE N===` blocks, and retries skipped pages once. If Vision is unconfigured or fails, `TesseractOcrEngine` rasterizes pages at 200 DPI via `mupdf` and runs `tesseract.js` (`OCR_LANG='eng'`).
   - **DOCX (`docx.ts`)**: `mammoth.convertToMarkdown` (fallback `extractRawText`) split into ~3,000-char virtual pages at paragraph/sentence boundaries.
   - **TXT (`text.ts`)**: BOM detection (UTF-8, UTF-16LE/BE) -> strict UTF-8 `TextDecoder` -> heuristic BOM-less UTF-16 -> `iconv-lite` `windows-1252` -> ~3,000-char virtual pages.
3. **Limits, chunking & embeddings (`ingest/pipeline.ts`, `ingestion/chunk.ts`, `ingestion/embed.ts`)**:
   - Enforces `LIMITS.MAX_PAGES_PER_DOC` (`60`) and chat context ceiling (`120_000` free / `400_000` BYOK estimated at `Math.ceil(chars / 4)`).
   - When `EMBEDDING_API_KEY` is configured (and not `test-key`), `chunkDocument` splits pages into heading/paragraph-aware chunks (~`600` target tokens, ~`80` overlap tokens) and `GeminiEmbedder` defaults to `gemini-embedding-2` (per-chunk `:embedContent` with inline `title: <document.name> | text:` / `task:` prefixes, `embedContentConfig.outputDimensionality: 768`, bounded concurrency `4`, up to 3 exponential-backoff retries). Legacy `EMBEDDING_MODEL=gemini-embedding-001` rollback remains supported (`:batchEmbedContents` with `taskType`, batch size `64`). Chat query embeddings in `apps/api/src/app.ts` use `taskType: 'RETRIEVAL_QUERY'`. When `VECTOR_STORE=pinecone`, vectors are stamped with `metadata.embeddingModel` (raw text stays in Postgres) and checked for mixed-model / untagged-v2 mismatches.
   - Writes `document_pages` (+ `chunks` / Pinecone upsert) and updates `documents.status = 'ready'` in a single Postgres transaction; triggers non-blocking `generateAndStoreSummary` (`document_summaries`).
   - Legacy note: `services/ingestion/pipeline.ts` (`runIngestionPipeline`) is superseded by `services/ingest/pipeline.ts` (`runIngest`).

### Retrieval & full-context

- **Default (`FULL_CONTEXT_CHAT=1`)**: `messages/handler.ts` loads all `document_pages` rows for every document linked to the chat and passes them in `<documents>`. If any linked document lacks `document_pages` (legacy upload), or when `FULL_CONTEXT_CHAT=0`, it falls back to vector/hybrid retrieval (`services/retrieval/search.ts`).
- **Summary queries**: `detectSummaryIntent` routes summary/overview/chapter prompts to stored `document_summaries` (`buildSummaryContext`).
- **Hybrid retrieval (`HYBRID_SEARCH_ENABLED=true`)**: `buildRetrievalQuery` prepends the previous user message for follow-up disambiguation, embeds via `GeminiEmbedder`, and runs `vectorSearch` (`pgvector` cosine distance `<=>` or `Pinecone` namespace query, `topK * 2`) + `fullTextSearch` (`ts_rank` + `plainto_tsquery('english')`, `topK * 2`) in parallel, fusing ranks with **Reciprocal Rank Fusion** (`1 / (60 + rank)`, `k = 60`, `DEFAULT_TOP_K = 8`, `DEFAULT_SCORE_THRESHOLD = 0.3` for vector-only). **Cross-encoder reranking is Planned (not implemented).**

### Prompt design

- `SYSTEM_PROMPT` (`services/retrieval/prompt.ts`) requires the response to start with `STATUS: ANSWERED | PARTIAL | NOT_IN_DOC`, enforces inline `[n]` source markers matching `<document index="n" name="..." page="...">` blocks, adapts length to the question, forbids inventing web or ungrounded facts, and embeds explicit prompt-injection resistance.
- **Untrusted data wrapping**: `escapeDocumentTags` escapes `<document>` / `</documents>` tags inside document text (`&lt;...&gt;`), and `escapeAttribute` escapes filenames.
- **Rolling conversation memory (`services/chatSummary/service.ts`)**: `maybeSummarizeChat` triggers asynchronously after an answer when messages since `summary_upto_message_id` exceed `LIMITS.SUMMARIZE_WHEN_MESSAGES_EXCEED` (`14`). It summarizes older turns (<=250 words, merged with prior `chats.summary`) keeping the latest `LIMITS.HISTORY_RECENT_MESSAGES` (`8`) intact, and injects `chats.summary` under `EARLIER CONVERSATION SUMMARY` alongside up to 6 recent turns (`buildMessages`).

### LLM provider abstraction, BYOK & SSRF

- **Adapters (`services/llm/*`)**: `routes/messages/handler.ts` routes all LLM calls through the `LLMProvider` registry (`GeminiProvider`, `OpenAIProvider`, `AnthropicProvider` via `fetch`, `OpenAICompatibleProvider` via `@ai-sdk/openai` + `createSafeFetch`, `MockLLMProvider` for `LLM_MOCK=1`). (The standalone unused `client.ts`/`resolver.ts` prototype files were removed to keep one single provider abstraction.)
- **Credential resolution**: `llm_keys` (active row) -> legacy `provider_keys` -> server `FREE_CHAT_API_KEY` (`mock` when `LLM_MOCK=1`).
- **AES-256-GCM encryption (`services/keys.ts`, `llm/keyStore.ts`)**: `KEY_ENCRYPTION_SECRET` must decode to exactly 32 bytes (64 hex chars, base64, or 32-byte UTF-8). Each key uses a fresh 12-byte random IV, 16-byte GCM auth tag, and AAD (`contexta-llm-key:v1:<userId>:<provider>` or `contexta-provider-key:v1:<userId>:<provider>`) to prevent cross-user/cross-provider row swapping. Only `keyLast4` is returned to clients; `redactLlmError` strips secret patterns (`key=`, `Bearer `, `sk-`, `AIza`, `xox*-`) before logging or streaming.
- **SSRF defense (`services/llm/ssrf.ts`)**: `assertSafeBaseUrl` and `createSafeFetch` enforce `https:` (plaintext `http://localhost` only if `ALLOW_LOCAL_LLM_URLS=true` and `NODE_ENV !== 'production'`), forbid URL credentials/query/fragment, block `localhost`/cloud metadata hostnames and `.local`/`.internal`, validate literal IPs and every DNS lookup result against private/loopback/CGNAT/link-local/ULA/NAT64 IPv4 & IPv6 ranges, pin the outbound TCP socket directly to the validated `resolvedIp` (`lookup: pinnedLookup`), and reject all 3xx redirects (`redirect: 'error'`).

### Auth

- **Better Auth (`apps/api/src/auth/auth.ts`)**: Drizzle adapter backed by `user`, `session`, `account`, `verification`. Passwords hashed with Better Auth's default `scrypt` (`8–128` chars; `requireEmailVerification: false` at login, gated at free-tier API routes via `requireVerified()`).
- **Sessions & Cookies**: 7-day DB session (`expiresIn: SESSION_TTL`, `updateAge: 86400`), `HttpOnly`, `Secure` + `SameSite=None` in production (`SameSite=Lax` locally), routed through Next.js `/api/auth/[...path]` so cookies are first-party on the web origin.
- **Abuse controls**: Disposable email blocklist (`auth/disposableEmails.ts`, 32 domains) enforced in `databaseHooks.user.create.before`; password reset revokes active sessions.

### Quota & abuse protection

- **Limits (`packages/shared/src/limits.ts` & `env.ts`)**:
  - `LIMITS.FREE_QUESTIONS_PER_USER`: `10` (tracked atomically in `users.free_questions_used` via `QuotaService.reserve`/`commit`/`refund`).
  - `LIMITS.FREE_WEB_SEARCHES_PER_USER`: `10` (counted from `usage_events` where `kind='web_search'` and `provider != 'tavily-byok'`); each web search also consumes `1` free question (`WEB_SEARCH_COST_IN_QUESTIONS`).
  - `LIMITS.FREE_VOICE_SECONDS_CAP`: `180`s (tracked in `usage_events` `kind='voice'`, `tokens_in` = clamped seconds).
  - `FREE_TOKEN_CAP` (`env.ts`): `50,000` legacy token ceiling in `UsageService` (`usage.free_tokens_used`), still checked in `routes/messages/handler.ts`.
  - `GLOBAL_DAILY_QUESTION_CAP` (`env.ts`): UTC-day cap across server-key questions, web searches, and demo questions (required `> 0` in `production`, `0` disables locally).
  - `DEMO_DAILY_CAP`: `5` questions/IP/UTC day.
  - Rate limits: `AUTH_IP` (`30/min`), `SIGNUP_IP` (`5/day`), `LLM_IP` (`20/min`), `CHAT_USER` (`120/min`), `SETTINGS_USER` (`20/min`), `USAGE_USER` (`60/min`), `DOCUMENT_USER` (`30/day`).
  - **Concurrency & Circuit Breaker**: 1 active streaming question per user (`quota:inflight:<userId>`, 120s TTL -> `409 REQUEST_IN_PROGRESS`); 3 upstream `429`s open `quota:circuit:open` for `60_000`ms -> `503 SERVER_BUSY_TRY_BYOK`.

### Background jobs & queue (`apps/api/src/queue/pgQueue.ts`, `services/ingest/worker.ts`)

- **PgQueue**: Backed by Postgres `jobs` table using atomic `UPDATE ... WHERE id = (SELECT id FROM jobs WHERE status = 'queued' AND run_at <= NOW() ORDER BY run_at ASC, created_at ASC FOR UPDATE SKIP LOCKED LIMIT 1)`.
- **Retries & Stale Recovery**: Up to `3` attempts with exponential backoff (`2^attempts * 5`s -> 10s, 20s), skipping retries on 4xx/corrupt/unsupported errors; `reclaimStaleJobs` resets `processing` jobs older than 5 minutes every 60s; `recoverStuckIngestions` resets mid-flight documents on API boot.
- **Workers**: `startIngestionWorkers` runs `2` concurrent `JobWorker` instances polling every `1000`ms (`50`ms when work was found) inside the API Node process.

### Frontend (`apps/web`)

- **Routing & Guard**: Next.js 15 App Router with `(auth)` (`/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify`), `(app)` (`/dashboard`, `/dashboard/[chatId]`, `/documents`, `/prompts`, `/skills`, `/settings`), `/demo`, and `/privacy`, `/terms`. `(app)/layout.tsx` runs `useSessionGuard()` (`accountApi.me()`); only HTTP `401` clears `localStorage` and redirects to `/login`.
- **State & Caching**: `AppProvider` syncs `chats`, `documents`, `bookmarks` with `localStorage` (`contexta_chats`, `contexta_documents`, `contexta_messages_store`) and reconciles optimistic local chats on first message send (`createChatOnServer`). `UiProvider` handles modals, `IconRail`, resizable sidebar (`210–480px`), and global keyboard shortcuts (`Ctrl/Cmd+K`, `Ctrl/Cmd+Shift+O`, `Ctrl/Cmd+B`, `Ctrl/Cmd+Shift+D`).
- **Transport & Streaming**: `lib/api/client.ts` forces relative `/api` calls with `credentials: "include"`, sets a 1.5s `markWaking()` indicator for Render cold starts, and `streamEvents()` parses SSE `data:` JSON frames.
- **Design System**: `globals.css` defines dark-first (`#0f0f12`, purple `#b4a4f7`, ice-slate web card `#1c1e23`/`#8fa4b5`) and light (`#ffffff`, `#8e7cc3`, `#eef2f6`/`#4a5b70`) CSS variables, `transitions.dev` skeletons, `prefers-reduced-motion` resets, interactive `[n]` citation popovers, and `200ms`/`150ms`/`120ms` motion tokens.

### Key TypeScript interfaces & signatures

```ts
// apps/api/src/services/llm/provider.ts
export interface LLMProvider {
  readonly id: string;
  stream(req: LLMStreamRequest): AsyncIterable<LLMStreamChunk>;
}

// apps/api/src/services/storage.ts
export interface StorageService {
  upload(key: string, buffer: Buffer, mimeType: string): Promise<string>;
  download(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}

// apps/api/src/services/search/types.ts (SearchProvider / Strategy)
export interface WebSearchStrategy {
  readonly id: string;
  answer(request: WebSearchRequest): AsyncIterable<WebSearchChunk>;
}

// apps/api/src/services/quota/quota.ts
export class QuotaService {
  hasByokKey(userId: string): Promise<boolean>;
  acquireInFlight(userId: string): Promise<boolean>;
  releaseInFlight(userId: string): Promise<void>;
  getStatus(userId: string, emailVerified: boolean): Promise<QuotaStatus>;
  reserve(input: ReservationInput): Promise<QuotaReservation>;
  recordProviderRateLimit(): Promise<void>;
  refund(input: ReservationInput): Promise<void>;
}

// apps/api/src/middleware/rateLimit.ts
export interface RateLimitStore {
  increment(key: string, windowMs: number): Promise<RateLimitResult>;
  close?(): Promise<void>;
}

// packages/shared/src/schemas.ts
export type StreamEvent =
  | { type: "status"; tag: "ANSWERED" | "PARTIAL" | "NOT_IN_DOC" }
  | { type: "delta"; delta: string }
  | { type: "sources"; sources: Source[] }
  | { type: "web_sources"; items: WebSource[] }
  | { type: "usage"; tokensIn: number; tokensOut: number }
  | { type: "done"; messageId?: string; freeQuestionsRemaining?: number; offerWebSearch?: boolean }
  | { type: "error"; code: string; message: string };

// apps/api/src/queue/queue.ts
export interface JobPayload { documentId: string; }
export interface JobRecord { id: string; documentId: string; attempts: number; }
export interface JobQueue {
  enqueue(job: JobPayload): Promise<void>;
  process(handler: (job: JobPayload) => Promise<void>): void;
  claimNextJob(): Promise<JobRecord | null>;
  completeJob(jobId: string): Promise<void>;
  failJob(jobId: string, error: Error, attempts: number): Promise<void>;
  reclaimStaleJobs(staleThresholdMs?: number): Promise<number>;
}
```

---

## 5. Cross-cutting concerns

### Security (STRIDE-lite & OWASP Top 10 mapping)

| Threat / OWASP Risk | Control Implemented | Gap / Residual Risk |
|---|---|---|
| **Spoofing / Broken Auth (A07)** | Better Auth DB sessions (`HttpOnly`, `Secure`, `SameSite=None` in prod), `scrypt` password hashes, single-use hashed email/reset tokens (1h TTL), session revocation on password reset, 32-domain disposable email blocklist. | `scrypt` used instead of `argon2id` (accepted risk in `docs/decisions.md`). |
| **Tampering / CSRF & CORS (A01, A05)** | Strict `cors` (`origin === WEB_ORIGIN`), mutating `/api/*` Origin/Referer check, Helmet headers, Zod input validation on all routes, server-generated `x-request-id`. | Custom `X-Contexta-Client` header omitted in favor of Origin/Referer + CORS. |
| **Cross-Tenant Data Leak / IDOR (A01)** | Every DB read/write scopes by `req.user.id`; foreign chat/doc/bookmark IDs return `404` (indistinguishable from missing); Pinecone isolated per `userId` namespace. | None known. |
| **Prompt Injection (LLM01)** | `<documents>` XML boundary with `escapeDocumentTags` + `escapeAttribute`; explicit `CRITICAL SECURITY RULE` instructions in `SYSTEM_PROMPT`. | Inherent LLM limitation; mitigated structurally, never eliminated. |
| **Secret Disclosure (A02)** | AES-256-GCM + per-user/provider AAD for BYOK keys; `keyLast4` only in API/export responses; `logger.ts` `redact()` masks sensitive keys; `redactLlmError` strips keys before streaming. | Plaintext keys live transiently in Node process memory during an LLM/search request. |
| **SSRF on Custom BYOK URLs (A10)** | `ssrf.ts`: HTTPS only, blocks private/loopback/CGNAT/metadata IPs & DNS answers, TCP socket pinned to resolved IP, `redirect: 'error'`. | None known (`ALLOW_LOCAL_LLM_URLS` disabled in `NODE_ENV=production`). |
| **Malicious Uploads (A04)** | Magic-byte inspection (`%PDF`, `PK\x03\x04`, zero NUL bytes), 50 MB DOCX decompressed zip-bomb scan, random UUID storage keys, `60`-page limit. | `multer.memoryStorage` buffers up to 10 MB in RAM (risk of OOM under concurrent uploads on 512 MB host). |
| **Abuse / DoS (A04)** | Redis/Memory fixed-window rate limits (IP + user), `GLOBAL_DAILY_QUESTION_CAP`, `DEMO_DAILY_CAP`, 1 in-flight lock/user, provider 429 circuit breaker. | Rate limiter fails open if Redis is unreachable (availability prioritized). |

### Privacy & GDPR-style controls

- **Upload privacy consent**: Free-tier users must accept `PRIVACY_NOTICE_TEXT` (`version: "2026-12-06"`, stored in `users.privacy_consent_at`) before uploading (`403 PRIVACY_ACK_REQUIRED`); BYOK users are exempt.
- **Web search privacy guard**: `assertSearchQuerySafe` prevents document text from leaking to Tavily (query `<= 200` chars, rejects any 40-char normalized substring from chat documents).
- **Data export (`GET /api/me/export`)**: Downloads `contexta-export.json` containing profile, document metadata, chats, messages, key metadata (never ciphertext/keys), and up to 1,000 `usage_events`.
- **Account deletion (`DELETE /api/me`)**: Requires password verification (`verifyPassword`) or typed email confirmation (Google-only accounts); cascades all DB rows, best-effort deletes stored files & Pinecone namespace, and sends confirmation email.
- **Anonymous demo**: Stores transcript only in Redis/memory (`demo:history:<anonId>`, 1h TTL); zero Postgres persistence.

### Observability

- **Implemented**: Custom structured JSON logger (`apps/api/src/lib/logger.ts` — **not** `pino`) writing timestamped JSON with recursive secret redaction; server-generated `x-request-id` (`middleware/requestId.ts`); `request_completed` access logs; `GET /health`; CLI report `pnpm --filter @contexta/api usage:report`.
- **Planned**: Error tracking (Sentry), OpenTelemetry / Prometheus metrics, centralized log aggregation, and uptime/error-rate alerting.

### Reliability & performance

- **Timeouts & retries**: `PROVIDER_TIMEOUT_MS` (`8000`ms) for key validation, `SEARCH_TIMEOUT_MS` (`20000`ms) for Tavily/Gemini search, `INFLIGHT_LOCK_TTL_MS` (`120000`ms), `GeminiEmbedder` 3x exponential backoff retry, `PgQueue` 3x job retry + 5-min stale reclamation, `FallbackWebSearchStrategy` (Gemini Grounding -> Tavily).
- **Graceful degradation**: `PGlite` local DB fallback in dev; in-memory `QuotaStore`/`RateLimitStore`/`DemoHistoryStore` when `REDIS_URL` is absent; `ConsoleEmailSender` when `RESEND_API_KEY` is absent; `buildExtractiveSummary` when LLM summarization is unavailable; `isWaking()` banner in `apps/web` after 1.5s latency for Render cold starts; `DemoPage` built-in reply fallback when API is unreachable.
- **Caching**: `document_summaries` cached in Postgres (`summary_status = 'ready'`); `chats.summary` caches rolling conversation summary; `web_answer` replayed idempotently on repeat click without re-calling search/LLM. **No general Redis LLM response cache exists.**

### Testing pyramid & RAG evaluation

| Layer | Framework / Command | Current Coverage |
|---|---|---|
| API Unit, Service & Integration | Vitest + Supertest + PGlite (`pnpm test` / `pnpm --filter @contexta/api test`) | **76** `.test.ts` files (`__tests__/`, `tests/unit/`, `tests/services/`, `tests/integration/`, `tests/routes/`, `tests/qa/`) |
| Web Unit & Component | Vitest + jsdom (`pnpm --filter @contexta/web test`) | **16** `.test.{ts,tsx}` files (`src/app`, `src/components/chat`, `src/context`, `src/lib`) |
| E2E & Accessibility | Playwright + `@axe-core/playwright` (`pnpm --filter @contexta/web test:e2e`) | **5** `.spec.ts` files (`auth`, `demo`, `journey`, `a11y`, `theme`) against `LLM_MOCK=1` API |
| Visual Contrast & Perf | `node scripts/contrast.mjs` (`test:contrast`), `node scripts/lighthouse.mjs` (`test:lighthouse`) | 52 WCAG AA token pairs (dark + light); Lighthouse thresholds (`perf >= 0.7`, `a11y/bp/seo >= 0.9`) |
| RAG Evaluation (`eval/`) | `npx tsx eval/run-eval.ts` (offline `FakeEmbedder` + `FakeLLMProvider`) | 68 questions across 4 docs + summary keyword checks; recorded baseline in `eval/results.md` (Hybrid RRF Hit@8 `69.6%`, MRR `0.307` vs Vector-Only `32.1%`, MRR `0.130`). Live LLM eval is **Planned**. |
| Load Testing | — | **Planned** (not implemented). |

---

## 6. Infrastructure and deployment

| Environment | Frontend | Backend & Worker | Database | Redis | Storage |
|---|---|---|---|---|---|
| **Local dev** | `localhost:3000` (`next dev`) | `localhost:3001` (`tsx watch`) | Docker `pgvector/pgvector:pg16` or `.pglite-data` fallback | Docker `redis:7-alpine` or Memory fallback | `./uploads` (`LocalStorageService`) |
| **Test / CI** | Playwright Next server | `apps/api/e2e/server.ts` (`LLM_MOCK=1`) | Per-process PGlite (truncated between tests) | `MemoryQuotaStore` / `MemoryRateLimitStore` | `MemoryStorageService` |
| **Production ($0 tier)** | **Vercel** (`https://contexta0x.vercel.app`, `.vercel/project.json`) | **Render** (`https://contexta-api-k1hl.onrender.com`, `TRUST_PROXY=1`) | **Neon** PostgreSQL (`pgvector`) | **Upstash** Redis (`REDIS_URL`) | **Backblaze B2** (`S3StorageService` SigV4) |

- **CI/CD**: `.github/workflows/ci.yml` runs `pnpm install --frozen-lockfile`, `@contexta/shared` build, `typecheck` (API + Web), `lint` (root + Web), `build` (API + Web), and `test` on push and pull request (`pnpm` store cached). Production deploys run via Vercel and Render Git integrations (`Dockerfile` is **Planned**).
- **Migrations**: `pnpm --filter @contexta/api db:generate` generates Drizzle SQL; `pnpm db:migrate` (dev) / `pnpm --filter @contexta/api db:migrate:prod` (`node dist/db/migrate.js`) applies migrations (`0000`–`0005`); `0005` includes an explicit rollback script in `apps/api/drizzle/down/`.
- **Rollback & backups**: Stateless Vercel/Render deployments roll back via platform deployment history; migrations are additive where possible (`0000`–`0004`); DB backups rely on Neon branch/point-in-time snapshots (free-tier retention limits apply); `pnpm --filter @contexta/api db:orphans` detects missing storage objects. To migrate or roll back embedding vector spaces (`gemini-embedding-2` ↔ `EMBEDDING_MODEL=gemini-embedding-001`), run `pnpm --filter @contexta/api db:reindex-embeddings --dry-run` first, then run without `--dry-run`.
- **Config & secrets**: Validated at startup by `apps/api/src/config/env.ts` (`assertProductionSecrets` fails boot if `BETTER_AUTH_SECRET`, `KEY_ENCRYPTION_SECRET`, `DATABASE_URL`, or `GLOBAL_DAILY_QUESTION_CAP` are missing/zero in `NODE_ENV=production`).

---

## 7. Architecture Decision Records

| ID | Context | Decision | Consequences |
|---|---|---|---|
| **ADR-01** | v1 needs exact answers across 1–10 user docs (~120k–400k tokens) without missing context from chunk boundaries. | Default to `FULL_CONTEXT_CHAT=1` reading `document_pages`; keep `chunks` + hybrid RRF behind `FULL_CONTEXT_CHAT=0`. | Higher prompt token usage per turn (capped at 120k/400k), zero chunk-miss errors in v1, instant fallback path for larger corpora later. |
| **ADR-02** | Need relational integrity (chats, quotas, auth) and optional vector search on $0 hosting. | Single PostgreSQL database via Drizzle ORM + `pgvector` (`vector(768)` + HNSW `vector_cosine_ops` index), with optional `Pinecone` offload. | Atomic SQL quota/ingestion transactions and simple ops; fast ANN cosine queries without external vector infrastructure. |
| **ADR-03** | Original spec asked for Argon2id; repo already shipped Better Auth with 400+ tests. | Keep Better Auth with its default `scrypt` password hashing and DB sessions. | Avoids invalidating existing password hashes or rewriting auth; accepted risk documented in `docs/decisions.md`. |
| **ADR-04** | Upstash free Redis caps daily commands; background document parsing needs durability across host restarts. | Implement `PgQueue` (`jobs` table + `FOR UPDATE SKIP LOCKED`) with 2 in-process workers instead of BullMQ. | Zero Redis command burn on polling and single-container Render deploy; worker concurrency shares API process RAM. |
| **ADR-05** | Users bring their own LLM/OpenAI-compatible keys and custom endpoints. | Encrypt keys at rest with AES-256-GCM + user/provider AAD (`keyLast4` only), and protect custom URLs with DNS-pinned SSRF `fetch`. | Prevents row-swapping, key leakage, and internal network/metadata SSRF; plaintext keys exist only transiently in RAM. |
| **ADR-06** | Vercel frontend (`contexta0x.vercel.app`) and Render API (`onrender.com`) sit on different domains, risking third-party cookie blocking. | Force relative `/api/*` requests in `apps/web`: Next.js rewrites for `/api/*` and a Node.js `/api/auth/[...path]` route handler preserving `Set-Cookie` on 302s. | First-party session cookies work reliably across browsers, including Google OAuth callbacks; adds minor Next.js proxy hop. |
| **ADR-07** | Users must know whether answers come from their docs or the open web without silent web leakage. | Enforce `STATUS: ANSWERED \| PARTIAL \| NOT_IN_DOC` first line; trigger web search only on explicit click or explicit web mode, rendered in a separate ice-slate card. | Eliminates silent hallucination/exfiltration; `Privacy` guard rejects 40-char doc substrings in Tavily queries. |
| **ADR-08** | Users upload scanned PDFs that `pdf-parse` cannot read. | Detect scans (`>=50%` pages `<40` chars), extract via Gemini Vision in 10-page MuPDF batches, fall back to MuPDF + Tesseract OCR. | High transcription accuracy without native binaries (MuPDF/Tesseract run in WASM); Vision calls count toward `global_usage_daily`. |
| **ADR-09** | Local dev and tests should run without external Redis or cloud DB setup. | Use `RedisQuotaStore`/`RedisRateLimitStore`/`RedisDemoHistoryStore` when `REDIS_URL` is set, falling back to in-memory maps (and `.pglite-data` in dev). | Zero-friction local setup and fast isolated tests; in-memory fallback is single-process only and never meant for multi-instance prod. |
| **ADR-10** | Hosting cost must remain $0/month across frontend, API, DB, Redis, and storage. | Deploy on Vercel + Render + Neon + Upstash + Backblaze B2 (custom SigV4 client) + Resend. | Zero monthly spend; accepts Render 15-min idle cold starts (mitigated in UI by `isWaking()`) and 512 MB RAM ceiling. |

---

## 8. Risks, trade-offs and known limitations

- **Upload RAM buffering**: `multer.memoryStorage()` buffers uploaded files in RAM (capped at `MAX_FILE_SIZE = 10 MB` from `@contexta/shared`). Concurrent uploads on Render's 512 MB tier risk OOM.
- **Render free-tier cold starts & in-process workers**: After 15 min idle, Render spins down both HTTP and `JobWorker`; first requests incur cold-start latency, and in-process workers share memory with request handling.
- **Dual/legacy modules**: `services/usage.ts` (`FREE_TOKEN_CAP = 50_000`) coexists with `QuotaService` (`FREE_QUESTIONS_PER_USER = 10`); `services/ingestion/pipeline.ts` is superseded by `services/ingest/pipeline.ts`; `MAX_DOCUMENTS_PER_USER` (`5` total uploads per user) caps total library uploads even though `LIMITS.MAX_DOCS_PER_CHAT_BYOK` is `10`.
- **Single-process test/dev caveat**: Running a `tsx watch` dev API server concurrently with Playwright E2E can cause the dev worker to claim test jobs from Postgres (`MemoryStorageService` files only exist in the test process).

---

## 9. Future work

- **Streaming disk/presigned uploads** to eliminate 10 MB RAM buffering on 512 MB hosts.
- **Cross-encoder reranker** for large-corpus `FULL_CONTEXT_CHAT=0` mode.
- **Dedicated ingestion worker process** (or BullMQ) + dead-letter queue visibility when scaling beyond 512 MB free hosting.
- **Observability & containers**: Add `Dockerfile`, OpenAPI spec generation, Sentry error tracking, and OpenTelemetry metrics.
- **Code cleanup**: Retire legacy `services/ingestion/pipeline.ts`, reconcile `MAX_DOCUMENTS_PER_USER` (`5`) with `MAX_DOCS_PER_CHAT_BYOK` (`10`), and consolidate `provider_keys` LLM fallback.
- **Live RAG eval & load testing**: Extend `eval/run-eval.ts` to support live LLM/pgvector runs and add k6/Artillery SSE load benchmarks.

---

## 10. Glossary

| Term | Definition in Contexta |
|---|---|
| **Full-Context Chat** | Default v1 mode (`FULL_CONTEXT_CHAT=1`) that sends every `document_pages` row of a chat's documents inside `<documents>` instead of top-K vector chunks. |
| **RAG (Retrieval-Augmented Generation)** | Optional mode (`FULL_CONTEXT_CHAT=0` or legacy docs) that embeds queries and retrieves top-K `chunks` before generating an answer. |
| **Embedding** | 768-dimensional dense vector produced by `GeminiEmbedder` (`gemini-embedding-2` default; `EMBEDDING_MODEL=gemini-embedding-001` rollback supported) for semantic similarity search. |
| **Chunk** | ~600-token (`80`-token overlap) page-aware text segment generated by `chunkDocument` and stored in `chunks`. |
| **Hybrid Search & RRF** | Parallel vector cosine search + PostgreSQL English full-text search (`ts_rank`), merged via Reciprocal Rank Fusion (`1 / (60 + rank)`). |
| **BYOK (Bring Your Own Key)** | User-supplied API key (`gemini`, `openai`, `anthropic`, `openai_compatible`, `tavily`, `assemblyai`) encrypted with AES-256-GCM; bypasses free-tier question caps. |
| **SSRF Pinning** | Outbound request protection (`ssrf.ts`) that resolves public DNS once, rejects private/metadata IPs, pins the TCP socket to the resolved IP, and blocks redirects. |
| **SSE (Server-Sent Events)** | HTTP streaming format (`text/event-stream`) emitting `status`, `delta`, `sources`, `web_sources`, `usage`, `done`, and `error` events. |
| **Vision Fallback & OCR** | Scan pipeline: `GeminiVisionTranscriber` transcribes 10-page PDF batches directly; `TesseractOcrEngine` rasterizes pages at 200 DPI via MuPDF as fallback. |
| **PgQueue** | PostgreSQL-backed job queue (`jobs` table) claiming work atomically via `FOR UPDATE SKIP LOCKED` with exponential backoff and stale-lock recovery. |
| **Better Auth** | Session/OAuth authentication library managing `user`, `session`, `account`, and `verification` tables with `scrypt` password hashing. |
| **Quota Reservation** | Optimistic `reserve -> commit | refund` lifecycle in `QuotaService` ensuring failed or aborted streams do not consume free questions. |
