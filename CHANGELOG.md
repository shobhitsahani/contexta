# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

- Unified shared limits (`MAX_FILE_SIZE` 10 MB, `MAX_PAGES` 60, `SESSION_TTL` 7 days, `DEFAULT_MODELS`) and derived `ErrorCodeSchema` directly from `ERROR_CODES` in `packages/shared`.
- Aligned `.env.example` model defaults (`gemini-3.5-flash-lite`) and added missing keys (`ALLOW_LOCAL_LLM_URLS`, `FREE_VOICE_SECONDS_CAP`, `ASSEMBLYAI_API_KEY`) to match `apps/api/src/config/env.ts`.
- Removed unused `apps/api/src/services/llm/client.ts` and `resolver.ts` duplicates (all chat traffic uses the `LLMProvider` registry in `services/llm/index.ts`).
- Added reversible Drizzle migration `0005_chunks_embedding_hnsw.sql` creating an HNSW `vector_cosine_ops` index on `chunks.embedding` (with `apps/api/drizzle/down/0005_chunks_embedding_hnsw.sql`).
- Added GitHub Actions CI workflow (`.github/workflows/ci.yml`) running `build`, `typecheck`, `lint`, and `test` with `pnpm` store caching.
- Added MIT `LICENSE` (2026 Shobhit Sahani) across root and all workspace `package.json` manifests, and copied `plan.md` to repo root.
- Community and architecture documentation (`README.md`, `docs/ARCHITECTURE.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `CHANGELOG.md`, and `.github/` templates).

## [0.1.0] - 2026-12-16

### Added

- **Full-Context Document Q&A**: Multi-document chats (up to 5 documents on free tier, 10 with BYOK) with `STATUS: ANSWERED | PARTIAL | NOT_IN_DOC` grounding protocol, inline `[n]` citation chips with sentence spotlight and hover popovers, and rolling conversation summarization (`chats.summary`). Optional chunked hybrid search (pgvector/Pinecone + PostgreSQL full-text search via Reciprocal Rank Fusion) remains configurable (`FULL_CONTEXT_CHAT=0`).
- **Document Ingestion & OCR**: PDF (`pdf-parse` + `mupdf` rasterization), DOCX (`mammoth`), and TXT (`iconv-lite`) parsing backed by an in-process PostgreSQL `PgQueue` (`FOR UPDATE SKIP LOCKED`), Gemini Vision reading for scanned PDFs with Tesseract OCR fallback, extractive/LLM document summaries, and an interactive "View text" drawer.
- **Explicit Opt-In Web Search**: Separate ice-slate `"From the web, not your document"` answer cards triggered only on user click (`Search the web?`) or explicit web requests, powered by Gemini Google Search grounding or Tavily with standalone query isolation, 10 free web searches, and sidebar Tavily BYOK management.
- **BYOK & Multi-Provider Model Selector**: Encrypted BYOK storage (AES-256-GCM) supporting Gemini, OpenAI, Anthropic, and custom OpenAI-compatible endpoints via a dual-column provider/model selector.
- **Voice Dictation**: Real-time AssemblyAI v3 streaming speech-to-text over WebSocket with 180s free cap, AssemblyAI BYOK support, and browser `SpeechRecognition` fallback.
- **Workspace Productivity & Themes**: Resizable desktop sidebar with slim icon rail, chat pinning/renaming/deletion, LibreChat-style bookmarks, saved Prompts and Skills libraries with `/commands` and `{{variable}}` substitution, dark/light themes meeting WCAG AA contrast, interactive `/demo` mode, and a marketing landing page with Three.js backdrop.
- **Free-Tier Deployment Setup**: Next.js 15 frontend (`apps/web`) configured for Vercel with same-origin `/api/auth/[...path]` proxy and `/api/*` rewrites, Express 5 API (`apps/api`) configured for Render, PostgreSQL/Neon + PGlite dev fallback, Redis/Upstash + memory fallback, and S3-compatible Backblaze B2/R2 storage.
- **Testing & Evaluation**: Vitest unit/integration/QA suites (`apps/api`, `apps/web`), Playwright E2E + `@axe-core/playwright` accessibility checks, WCAG contrast and Lighthouse scripts, and an offline `eval/` RAG harness (`68` questions across sample docs).

### Security

- Enforced SSRF validation and DNS-pinned outbound fetch on all custom OpenAI-compatible BYOK requests (normalizing trailing dots, handling encoded responses, and blocking private/metadata IPs with an explicit dev-only `ALLOW_LOCAL_LLM_URLS` opt-in).
- Added `Origin`/`Referer` CSRF checks on mutating `/api/*` routes, strict user-ownership scoping across document/chat/summary queries, random UUID storage keys on uploads, and `client`-sent `isDemo` stripping.
- Cleared all user-scoped `localStorage` data on logout, 401 redirect, and account deletion; preserved multi-value `Set-Cookie` headers in `/api/auth/[...path]` for Google OAuth redirects; upgraded `next` to `15.5.29`.
