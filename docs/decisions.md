# Decisions log

Every assumption made while building, by phase. Newest first within a phase.

---

## Cross-cutting: reconciliation with Part A (2026-12-05)

**Context.** The Phase 0–14 build document (Part A) describes a greenfield build with a
different architecture from what already exists in this repo. The repo already contains a
working backend: 420 tests passing, Better Auth, Drizzle, pgvector, a Postgres job queue, SSE
chat, and a Next.js frontend.

**Decision.** Do not rewrite working code to match Part A's file/table names. Treat Part A as
the *requirements* and the repo as the *implementation*, and close the gaps that matter.

Mapping:

| Part A requirement | Existing implementation | Status |
|---|---|---|
| `users`, `sessions` | Better Auth `user`, `session`, `account`, `verification` | Present, different names |
| `email_tokens` | Better Auth `verification` (single-use, hashed, 60 min) | Present |
| `llm_keys` | `provider_keys` (AES-256-GCM, per provider) | Present |
| `document_pages` | `chunks(page, content)` — page text is stored per chunk | Present, different shape |
| `usage_events` | — | **Added in Phase 1 delta** |
| `global_usage_daily` | — | **Added in Phase 1 delta** |
| Argon2id passwords | Better Auth default (scrypt) | Deviation, see Phase 2 |
| Full-context reading, no chunks | pgvector retrieval with citations | Deviation, see Phase 6 |
| `POST /chats/:id/documents` | `POST /documents` with `chatId` linking | Deviation, see Phase 3 |

**Why not rebuild:** rewriting would delete 420 passing tests and a working frontend for no
user-visible gain. The deviations above are product-level choices already recorded in
`agents.md` (chunked retrieval + citations, token budget instead of question count).

**Reversal cost:** low for the new tables (purely additive). High for auth and retrieval.

---

## Phase 0 — Repo, tooling, CI

- Assumed pnpm workspaces (`apps/web`, `apps/api`, `packages/shared`) over Part A's exact
  folder names; `docs/` and `eval/` already exist at the root.
- ESLint flat config, Vitest, TypeScript strict with `noUnusedLocals` and
  `noUnusedParameters` on.

## Phase 1 — Database schema and data access

- Added `usage_events` and `global_usage_daily` (migration `0001_milky_thunderbolts.sql`).
- Added `chats.summary`, `chats.summary_upto_message_id` for Phase 9 history summaries.
- Added `documents.extraction_method`, `documents.token_estimate` for Phase 4.
- Added `users.is_active` for account deactivation.
- All changes are additive. No column, table or index was dropped.
- `document_pages` was **not** added: `chunks` already stores page-scoped text, and a second
  copy would drift. Full-context assembly (if adopted) can read `chunks` grouped by page.
- `email_tokens` was **not** added: Better Auth's `verification` table already stores hashed,
  single-use, expiring tokens.
- Repositories live in `src/db/repositories/` for new code; older routes still query Drizzle
  directly. Both are typed; no raw SQL outside `db/`.

## Phase 2 — Authentication

- Better Auth implements signup, login, logout, session, email verification, password reset
  and Google. Part A's endpoint list is satisfied through `/api/auth/*`.
- **Deviation:** password hashing is Better Auth's default (scrypt), not Argon2id. Switching
  would invalidate every stored password. Recorded as accepted risk.
- **Deviation:** CSRF relies on the strict CORS allowlist plus Better Auth's origin check, not
  the `X-Contexta-Client` header. Adding the header would break every existing client and test
  for a modest gain; revisit if the API is ever exposed cross-origin without a proxy.
- Rate limits: auth routes 30/min per IP (env `AUTH_IP_RATE_LIMIT_MAX`).
- Email: Resend when `RESEND_API_KEY` is set, otherwise the link is logged in development.

## Phase 3 — Chats, upload and storage

- **Fixed:** `createDocumentsRouter` and `createMessagesRouter` existed but were never mounted
  in `createApp`. `POST /api/documents` and `POST /api/chats/:id/messages` returned 404. The
  documents router is now mounted at `/api/documents` behind `requireAuth` + `requireVerified`.
  The messages router is mounted at `/api/chats/:id/messages` for **POST only**: its GET handler
  returns 403 (not 404) and a different body shape, so GET history stays with the user-scoped
  chats router. A request probe confirmed another user gets 404 on GET and the owner gets 200.
- Added a per-user upload limiter: 30/day (`DOCUMENT_USER_RATE_LIMIT_MAX`).
- File type is decided by magic bytes, not the extension (`validateFileSignature`).
- DOCX decompressed size is capped at 50 MB to stop zip bombs.
- Uploads are buffered in memory (`multer.memoryStorage`) because signature validation needs
  the bytes. Part A asks for streaming; moving to a temp-file upload is tracked as a follow-up
  and is the main remaining memory risk on a 512 MB host.
- Per-user document cap is 5 (`MAX_DOCUMENTS_PER_USER`), not per-chat. Part A's per-chat
  5/10 split is not implemented; the upload route has no chat id.
- Privacy acknowledgement exists as `users.privacy_consent_at` but is **not enforced** on
  upload yet; enforcement lands with the frontend notice in Phase 10.
- `pnpm --filter @contexta/api db:orphans` finds rows whose file is missing. Orphaned files
  cannot be found because `StorageService` has no `list()`.

## Phase 4 — Ingestion (2026-12-06)

- PDF/DOCX/TXT are parsed into `document_pages` (one row per page, page text plus a token
  estimate). The original file is parsed once; chat reads the stored pages.
- Scanned PDFs are detected by empty-page ratio, then sent to Gemini directly (PDF file part)
  in ranges of 10 pages. If vision fails, Tesseract OCR is the fallback. `OCR_ENGINE=off`
  disables OCR for tests.
- The same parsed pages are also chunked and embedded into `chunks` when an embedder is
  configured. This keeps the existing retrieval, summaries and citations working while the
  page rows remain the source of truth. Tests pass `embedder: null` because PGlite has no
  pgvector.
- Limits: `LIMITS.MAX_PAGES_PER_DOC` (60) and the per-chat context budget from
  `packages/shared/src/limits.ts`. Token counts are estimates (chars / 4) before the call.
- Worker: two in-process jobs, `FOR UPDATE SKIP LOCKED` queue, stale `processing` rows are
  reset to `uploaded` and re-queued on boot. `POST /documents/:id/retry` re-queues a failed
  document up to three attempts.
- Upload now writes `status = 'uploaded'`; the pipeline also accepts legacy `queued`,
  `parsing` and `embedding` rows.
- `GET /chats/:id/documents` returns the chat's documents with status, error code, page count
  and token estimate.

## Phase 5 — LLM / BYOK (2026-12-06)

- One `LlmClient` interface (`aiTypes.ts`) implemented with the Vercel AI SDK in `client.ts`.
  Gemini, OpenAI, Anthropic and any OpenAI-compatible endpoint share streaming, usage
  normalization and error mapping.
- Credentials: `resolver.ts` prefers the active `llm_keys` row, then a legacy
  `provider_keys` row, then the server free-tier key. A missing free allowance throws
  `QUOTA_EXHAUSTED_BYOK_REQUIRED`; an unverified email throws `EMAIL_NOT_VERIFIED`.
- `llm_keys` stores one active key per user (partial unique index), AES-256-GCM ciphertext,
  IV, auth tag, last four characters, optional base URL and model. AAD binds the row to the
  user and provider. Decryption failure is treated as "no key", never a crash.
- Custom base URLs are SSRF-checked (`ssrf.ts`): https only, no credentials/query/fragment,
  no localhost/private/link-local/metadata names, and every DNS answer is checked. Plain
  http is allowed for localhost only outside production.
- `PUT/GET/DELETE /settings/llm-key` store and return metadata only. Built-in providers are
  validated with the existing read-only key check; custom endpoints are checked with a
  `GET {baseUrl}/models` call. `GET /settings/llm-models` returns suggestions.
- `LLM_MOCK=1` selects a deterministic mock model. Tests never touch a provider.
- Errors map to the shared `LLM_*` codes; secret-looking substrings are redacted before a
  message is streamed or logged.

## Phase 6 — Chat core (2026-12-06)

- **Full-context is the default** (`FULL_CONTEXT_CHAT=1`): the chat loads every page of every
  linked document and sends it in one prompt. This matches the v1 product decision. Set
  `FULL_CONTEXT_CHAT=0` to use the existing vector retrieval instead.
- Fallback: if any linked document has no page rows (uploaded before Phase 4), the request
  uses vector retrieval for the whole chat rather than silently ignoring that document.
- The prompt wraps all document text in `<documents>` and escapes any `</documents>` /
  `<documents>` sequence inside the text, so a document cannot close the data block.
- The model must start with `STATUS: ANSWERED|PARTIAL|NOT_IN_DOC`. The route buffers the
  first line, emits a `status` event, and never shows the tag to the user.
- SSE events: `status`, `delta`, `sources`, `usage`, `done`, `error`; keep-alive comments
  every 15s. `done.offerWebSearch` is true when the answer was partial or not in the docs,
  but the route never searches the web itself.
- Citations are suppressed for full-context answers unless the question asks for
  cites/sources/references/pages. RAG answers keep their existing citation behaviour.
- History, auto-title, free-question quota, reservation/refund and the one-in-flight guard
  are reused from the existing chat route.
- **Assumption:** `document_pages` is additive; old chunks were not deleted. Turning
  `FULL_CONTEXT_CHAT=0` restores the previous behaviour without re-ingesting anything.

## Phase 7 — Web search (2026-12-06)

- Web search is user-initiated only. `POST /messages/:id/web-search` accepts only an
  assistant `not_in_doc` message; nothing searches automatically.
- Strategies: `GeminiGroundingStrategy` for Gemini, `TavilyStrategy` for every other
  provider, plus `MockSearchStrategy` for tests. Tavily uses the query-writer prompt, then a
  single basic search (max 5 results) and an answer restricted to those results.
- Privacy guard (`services/search/privacy.ts`): a search query may not exceed 200 characters
  or contain a 40-character normalized run copied from the user's documents. Document text is
  used only for that check; it is never sent to Tavily.
- A web answer is stored as `kind = 'web_answer'` with `parent_message_id`, `sources`
  (title + URL), provider/model, token counts and `counted_as_question = true`.
- A second click replays the saved answer without charging. A failed search refunds the
  reservation. Web searches count once against the free quota and the global cap.
- Source URLs are cleaned and deduplicated, limited to 5, and only `http`/`https`.
- Web UI: the button appears only on a finished `not_in_doc` message and is hidden once a
  `web_answer` child exists. It is labeled "uses 1 question". Web answers render link chips
  from `webSources` instead of document page citations.
- **Assumption:** Gemini grounding sends only the question and recent turns, not document
  text; the same status protocol and not-in-document flow are unchanged.

## Phase 8 — Quotas, abuse protection and demo (2026-12-06)

- `QuotaService` replaces the simple Phase 6 token check: `reserve` before the model call,
  `commit` on success, `refund` on failure. It counts questions, not tokens, against
  `LIMITS.FREE_QUESTIONS_PER_USER`.
- Counters live in `QuotaStore`: Redis when `REDIS_URL` is set, otherwise an in-memory store
  for local development and tests. Per-user free usage is also stored on
  `users.free_questions_used` so it survives a Redis restart.
- The global cap uses `GLOBAL_DAILY_QUESTION_CAP` and a UTC day key. **Assumption:** until a
  provider reset time is configured, the day boundary is UTC midnight; changing it only
  shifts when counters reset.
- `0` disables the global cap locally. Production boot fails if the value is missing.
- The circuit breaker opens after `CIRCUIT_BREAKER_THRESHOLD` provider rate limits within
  `CIRCUIT_BREAKER_COOLDOWN_MS`, returns `SERVER_BUSY_TRY_BYOK`, and resets automatically.
- One in-flight question per user (`REQUEST_IN_PROGRESS`) uses a Redis/memory lock with
  `INFLIGHT_LOCK_TTL_MS`.
- Per-IP LLM limits use `LIMITS.IP_RATE_LIMIT_PER_MINUTE`; `TRUST_PROXY` must match the host
  so `req.ip` is the real client address.
- New-account creation has a stricter per-IP daily cap (`SIGNUP_IP_RATE_LIMIT_MAX`, default 5,
  `SIGNUP_IP_RATE_LIMIT_WINDOW_MS` default 24h) on top of the 30/min auth IP limit. Sign in,
  verification and password reset keep only the per-minute limit.
- Disposable email domains are blocked in a Better Auth user-create hook
  (`apps/api/src/auth/disposableEmails.ts`). The list is a plain array, easy to extend.
- Demo mode uses the fixed sample document at
  `00000000-0000-4000-8000-000000000001`, seeded at boot when `DEMO_SEED_ENABLED=1`.
  History is stored in Redis/memory for `DEMO_HISTORY_TTL_SECONDS`, never in Postgres.
  The demo cap is `DEMO_DAILY_CAP` (default 5, matching the shared limit). Demo questions
  count toward the global cap. The demo sends `offerWebSearch: false`; the UI shows a signup
  prompt instead. Demo uses the same status protocol as normal chat.
- `GET /me/usage` adds `freeQuestions*`, `hasByokKey` and `serverStatus`; legacy token fields
  stay for older clients.
- Web UI: the header and settings meter read `freeQuestionsRemaining`; a 402 or
  `SERVER_BUSY_TRY_BYOK` opens the BYOK settings dialog. The demo page uses
  `POST /api/demo/session` and the demo SSE endpoint when the API is reachable, and falls
  back to the built-in sample replies when it is not.
- `scripts/usage-report.ts` (`pnpm usage:report`) prints daily questions, web searches,
  vision calls, tokens and demo usage from `usage_events`.

## Phase 9 — Chat management, summaries, account deletion (2026-12-06)

- `GET /chats` returns `{ chats, nextCursor }`, supports `q`, `limit` (default 30) and cursor
  pagination. Pinned chats are ordered by `pinnedAt` and returned on the first page only;
  subsequent pages contain unpinned chats ordered by `updatedAt`.
- `PATCH /chats/:id` trims titles, enforces 1–80 characters and rejects control characters;
  pinning sets `pinned_at`, unpinning clears it.
- `DELETE /chats/:id` is idempotent for an owned chat. Documents linked only to the deleted
  chat are removed with their stored files; documents also linked to another chat stay.
- Adding or removing a document appends a `notice` message so the transcript explains the
  change. Only the current document set is sent to the model.
- History summarization runs after a completed answer, only when messages after
  `summary_upto_message_id` exceed `LIMITS.SUMMARIZE_WHEN_MESSAGES_EXCEED`. It keeps the last
  `LIMITS.HISTORY_RECENT_MESSAGES` messages, merges the existing summary, stores the result in
  `chats.summary` and records a `summary` usage event. It never blocks or fails an answer.
- `buildContext` adds the stored summary as an "Earlier conversation summary" block before
  recent messages; web answers are prefixed so the model knows they are not from documents,
  and notices are included as short notes.
- Account deletion verifies the password with Better Auth's `verifyPassword` for password
  accounts. Google-only accounts must type their email address. The user row is deleted
  first (cascading data), then stored files are removed and a confirmation email is sent.
  File-deletion failures never block account deletion and are logged as best-effort cleanup.
- `GET /me/export` returns JSON with chats, messages, document metadata and usage, never
  document files or key material.
- Web UI: the dashboard loads persisted messages when a real chat is opened, `GET /chats`
  returns `documentIds` for the attached-document state, and settings has "Download my data"
  and a confirmed "Delete account" action (password, or typed email for Google-only accounts).
- **Assumption:** old `web_answer` messages remain in history after their source document is
  deleted; they keep their stored sources and are labeled as web answers.

---

## Phase 10 — UI/theme (docs/ui-spec.md) (2026-12-10)

- Skills installed under `.agents/skills/` (`emil-design-eng`, `transitions-dev`); skeleton
  loading uses transitions.dev skeleton mode (chat messages, sidebar, documents panel,
  web card) with `prefers-reduced-motion` disabling all animation.
- Theme: `light`/`dark` only, dark default, key `contexta-theme`, blocking inline script in
  the root layout (no flash). `ThemeProvider` also sets `data-hydrated="true"` on `<html>`
  after mount; Playwright specs wait on it so they never type into unhydrated forms.
- `--danger-text` token added (dark = `--danger`, light = `#b91c1c`): `--danger` (#ef4444 /
  #dc2626) on `--danger-soft` misses 4.5:1 in light theme (4.27:1); error text uses
  `--danger-text` (5.36:1). Success/warning on their soft tints are icons (non-text), 3:1.
- `scripts/contrast.mjs` (`pnpm test:contrast`) reads tokens from `globals.css` and checks
  52 fg/bg pairs (26 per theme) against WCAG AA; translucent tokens are composited over `--bg`.
- Documents panel is a fixed overlay (right sheet / bottom sheet) so opening it never moves
  the centered message column.
- `createChat` is local-only; the first send calls `createChatOnServer` with the ready
  document IDs and reconciles the local row to the server chat (needed for persisted UUIDs
  in the web-search flow). Offline creation falls back to local mock answers.
- Workspace removing a document detaches it from the chat only; the global `/documents`
  page deletes it.
- `View text` reads locally extracted text saved at upload time (graceful fallback copy
  when unavailable); the server remains the canonical extraction.
- Persisted assistant content keeps its leading `STATUS:` line; `lib/message-content.ts`
  strips it before rendering and derives the NOT_IN_DOC/PARTIAL presentation.
- File size limits come from `LIMITS.MAX_FILE_SIZE_MB` (15 MB); no hard-coded values.
- Document polling uses `cache: "no-store"`: Express ETags otherwise produce 304s that
  `apiRequest` treats as errors and stale statuses hide ingestion progress.
- **Backend changes (flagged, test-mode only):** three minimal `LLM_MOCK=1` fixes were
  required for the mandated offline Playwright journey — (1) demo route uses the mock
  provider under `LLM_MOCK`, (2) `createWebSearchStrategy` returns `MockSearchStrategy`
  for provider `mock`, (3) the web-search credential resolver returns mock credentials
  under `LLM_MOCK`. No production behavior changes. Also fixed the Playwright config's
  `KEY_ENCRYPTION_SECRET` to a 64-char hex value (must decode to exactly 32 bytes).
- Stale `tsx watch` dev servers must not run during e2e: they poll the same Postgres job
  queue, and test storage is per-process memory (`NODE_ENV=test`), so a dev worker can
  steal an ingestion job and fail it (`File not found in storage`).
- Settings has four tabs: Account, Appearance, API key, Data. API-key dialog keeps the
  existing `ApiKeyForm` (Test + Save) inside the new shell.
- Old unused components were left in place rather than deleted; every routed page renders
  the new UI. **Follow-up (same day):** the legacy components only reachable from the
  unlinked `/prototype` route (`message-list`, `message-bubble`, `markdown-renderer`,
  `chat-input`, `analyzing-card`, `source-panel`, `brief-panel`, `drop-zone`), the dead
  `settings-dialog`/`byok-key-form`, and unused `ui/{card,form,separator,segmented-control}`
  were deleted along with `/prototype`. The two types live code borrowed from them moved:
  `BriefData` → `lib/brief-helpers.ts`, `AnalyzingStep` → `lib/document-flow.ts`.
- API test flake fix: `createTestDatabase` booted a fresh PGlite (~2.2s WASM startup) per
  test; under 68 parallel fork workers this blew the 30s hook timeout sporadically. It now
  keeps one migrated PGlite per test process and truncates all tables between tests
  (returned `client` is a proxy whose `close()` resets instead of closing). Full API suite:
  524/524 in ~53s (was ~138s with timeouts).
- `apps/api/uploads/` (local-storage runtime files) is gitignored.

### better-motion skill application (2026-12-10)

- Installed `better-motion` via `npx skills add jakubkrehel/skills --skill better-motion`
  (the installer also added `better-interface` to `skills-lock.json`; both folders are
  committed). No motion library added: the web app has no `motion`/`framer-motion`
  dependency, so CSS recipes are used throughout and project motion tokens/curves in
  `globals.css` are kept as the motion language.
- **Conflict flagged:** `docs/ui-spec.md` section 11 locks 200ms panel slides, 150ms
  hovers and 120ms toast fades, while better-motion's table starts panels/modals at
  350-450ms and dropdowns at 250ms. Docs win (per `AGENTS.md`): panel/dialog durations
  stay on the spec tokens (dialog now uses the 200ms `--duration-panel` token instead
  of 150ms); values with no spec counterpart take the skill's exact numbers.
- Press feedback unified to `0.96` over 150ms (was 0.95/0.97/0.98/0.99 done four ways),
  gated with `enabled:` so disabled buttons never scale; the landing CTA is a link
  (cannot be disabled), so it keeps plain `active:`. `Button` gained a `static`
  opt-out prop. Every press-transition names its properties (no bare `transition-all`
  existed; sidebar "New chat" named `transform` explicitly where it was missing).
- Dialog enters from `scale(0.98)` (was 0.96) and exits shorter/smaller to `0.99` over
  150ms via Radix `data-state="closed"`; overlay fades out on close the same way.
  Panels now enter from the side they open from (left drawer `-16px`, bottom sheets
  `translateY` on mobile / `translateX` at `lg`); Radix-mounted panels exit in 150ms.
  Custom conditionally-rendered panels (documents panel, sidebar drawer, row menus)
  still unmount instantly on close — no exit is faked for them.
- Frequent menus (chat-row, user, document-row) keep the existing 150ms opacity-only
  fade with no scale/entrance, per the skill's high-frequency rule.
- Landing hero (infrequent first load) now staggers eyebrow/headline/subcopy/CTAs
  100ms apart over 300ms with `translateY(12px)` + `blur(4px)`; movement/blur are
  gated behind `prefers-reduced-motion: no-preference`, opacity runs for everyone.
- Icon swaps cross-fade with the CSS recipe (scale 0.25, blur 4px, 300ms
  `cubic-bezier(0.2,0,0,1)`, `motion-reduce:` opacity-only): theme Sun/Moon and
  Copy/Copied. Both icons stay mounted in one grid cell; the text label remains the
  static cue.
- Theme switching suppresses transitions (`transition:none` override, style flush,
  restore after two animation frames) in `ThemeProvider.setTheme`, so color
  transitions do not smear on toggle. The existing global reduced-motion reset in
  `globals.css` remains the gate for keyframed motion.
- Not verified: the skill's slowed-replay browser check (0.1x playback, mid-flight
  reversal) was not run; exit behaviour of Radix Presence waiting on the CSS
  animation is asserted from the Radix API, not observed in a browser.

## Post-phase: AI chat citation chips (2026-12-10)

- Request: Perplexity-style citation chips (reference video) — inline
  icon + domain/file chips in the answer, hover popover with the exact
  quote and a `< n / N >` pager, cited sentence lit while the rest dims,
  and a collapsible "N sources" footer with numbered rows.
- Decision overriding the locked "no citations by default" rule (user
  request is the override): document-answer prompt rule 3 now requires
  inline `[n]` citations right after each claim. Page numbers and file
  names stay out of the answer body unless the user asks. The Phase 7
  citations QA test expectation was updated to the new wording.
- Frontend renders pending loading chips (`[spinner] + shimmer`) while streaming before `sources` resolves, then swaps to resolved icon + domain/file chips (and keeps stray `[n]` markers without matching sources as literal text after streaming ends).
- Full-context chat (`FULL_CONTEXT_CHAT=1`) no longer suppresses `sources` by default; `messages/handler.ts` filters emitted/saved `sources` to the cited `[n]` markers when matched, and falls back to all retrieved hits otherwise.
- Web search (`WebSource`) includes optional `snippet` (`packages/shared`, `TavilyStrategy`, `MockSearchStrategy`) and `WEB_SEARCH_PROMPT` instructs inline `[n]` markers so web popovers show "Exact quote" + "Read post" when snippets are returned (Gemini grounding has URL/title only, so its popovers omit the quote badge).
- No remote favicons (ui-spec section 6 kept): document icon or a local one-letter monogram stands in for the site glyph.
- "Jump to passage" opens the document drawer with the snippet marked (matching exact, `...`/`…`-truncated, or whitespace-wrapped text) and scrolled into view; `/api/demo/session` returns the active demo document text so `/demo` highlights passages identically.
## Post-phase: web answer card palette (2026-12-11)
- Request: replace the amber web answer card with the ice-slate design from the
  supplied reference (dark surface, slate header and chips).
- Tokens only: `--web-bg: #1c1e23`, `--web-border: rgba(143,164,181,0.28)`,
  `--web-label: #8fa4b5` in dark; `#eef2f6 / #c6d0da / #4a5b70` in light.
  Amber stays reserved for quota and warning states, so the web card no longer
  shares a color with "running low" messaging.
- Source chips use a slate badge fill (`--web-label` mixed into `--web-bg`) and
  the footer source stack rings with `--web-bg`, so chips sit on the card
  surface instead of the page background.
- Contrast: label on card 6.5:1 dark, 6.2:1 light; active chip text on
  `--web-label` 7.4:1 dark, 7.0:1 light; label on the chip fill 5.2:1 dark.
  Icon plus label still carry the meaning, so color is never the only cue.
- Updated `docs/ui-spec.md` sections 2, 6 and 13, and the locked product
  decision in `AGENTS.md`, to match.
## Post-phase: landing composer matches the real composer (2026-12-11)
- Request: replace the homepage preview composer with the workspace composer
  from the reference (attach plus, Search toggle, model label, mic, send).
- The preview now mirrors the real composer: `+` attach, globe `Search` toggle
  (aria-pressed, sky tint when on), read-only model label
  `gemini-3.5-flash-lite`, mic, and a send button that is disabled until text
  is typed. The checkbox and "Upload"/"Search the web" pills are gone; quick
  prompt chips stay because they drive the demo.
- Mic runs browser dictation only (no API, no AssemblyAI key on the landing
  page); unsupported browsers get a toast. The model label is decorative, the
  same as the top-bar model pill.
- New CSS in `landing.css`: `.lp-lc-composer-tools`, `.lp-lc-tool-btn`,
  `.lp-lc-icon-btn`, `.lp-lc-model-select`; send button uses theme tokens
  (`--lp-ink` / `--lp-ground`) with a dimmed disabled state instead of a
  hard-coded white circle.
- Extracted the duplicated preview markup into one `MockComposer` component so
  the empty and conversation states stay in sync.

## Post-phase: static model label in the top bar (2026-12-11)
- Request: remove the model-selector dropdown from the chat top bar.
- The pill now shows the active model name plus the provider logo as plain text (no chevron, button role, shortcut, or flyout). model-selector.tsx stays in the codebase but is no longer mounted.
- Model/provider switching is therefore unavailable in the UI for now; the active label still follows the saved BYOK key reported by /settings/llm-key.

## Post-phase: chat bookmarks (2026-12-12)
- Request: copy LibreChat's bookmark feature. LibreChat models a bookmark as a
  user-owned **conversation tag** (`TConversationTag`): name, optional
  description, a drag-order position, and a count of tagged conversations,
  attached many-to-many. Contexta copies that model, not message bookmarks.
- Data: `bookmarks` (user-scoped, unique name per user, position) plus the
  `chat_bookmarks` join table. Deleting a bookmark or chat cascades its links.
  `bookmarkIds` is returned on every chat list/get/create/update response so the
  web client can render the ribbon state without a second request.
- API: `GET/POST/PATCH/DELETE /api/bookmarks` and
  `PUT /api/chats/:id/bookmarks` (replace-set, matching LibreChat's tag flow).
  Duplicate names return the new `BOOKMARK_NAME_TAKEN` code. Limits live in
  `LIMITS`: 50 bookmarks per user, 20 per chat, name 128 chars, description
  1048 chars.
- UI: the header ribbon opens a menu (New bookmark, toggle list with per-tag
  counts, Manage bookmarks). It only renders for persisted chats; the create
  dialog's "Add to this chat" checkbox is shown there and defaults on. The
  sidebar gets a Bookmarks view (search, create, edit, delete, up/down reorder)
  and clicking a row filters the chat list with a removable chip.
- Reorder uses explicit up/down buttons rather than LibreChat's drag-and-drop
  (no new drag dependency); positions are persisted through PATCH.
- The header pin button previously used a `Copy` glyph as a placeholder; it now
  uses lucide `Pin`/`PinOff`. The Memories rail icon moved from `Bookmark` to
  `Brain` so it no longer duplicates the Bookmarks `BookMarked` icon.
- Not copied: LibreChat's bookmark permission/role matrix and its separate
  side-panel drag session. Contexta has no roles, and the API still scopes every
  bookmark and link by the authenticated user id.
- Verified with 11 API tests, the existing chats suite, 85 web unit tests, and a
  Playwright pass (create from header, toggle, panel create/rename/delete,
  filter). The smoke account is unverified, so `/api/documents` returns 403
  `EMAIL_NOT_VERIFIED` during the run; that gate predates bookmarks and is
  unrelated.
