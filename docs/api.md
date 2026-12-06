# API reference

Base URL in development: `http://localhost:3001`. The web app proxies `/api/*` to this origin
(see `apps/web/next.config.mjs`).

All responses are JSON unless noted. Errors use:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Human readable." } }
```

---

## Health

### `GET /health`
No auth. `200 { "status": "ok" }`.

---

## Authentication

Better Auth is mounted at `/api/auth/*` and owns the auth tables (`user`, `session`,
`account`, `verification`). The paths below are Better Auth's defaults.

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/api/auth/sign-up/email` | `{ email, password, name }` | Creates the user, sends verification email |
| POST | `/api/auth/sign-in/email` | `{ email, password }` | Sets the session cookie |
| POST | `/api/auth/sign-out` | — | Clears the session |
| GET | `/api/auth/get-session` | — | `{ user, session }` or `null` |
| GET | `/api/auth/verify-email?token=` | — | Marks the email verified |
| POST | `/api/auth/send-verification-email` | `{ email }` | Resend verification |
| POST | `/api/auth/forget-password` | `{ email }` | Always `200` |
| POST | `/api/auth/reset-password` | `{ token, newPassword }` | Revokes existing sessions |
| GET | `/api/auth/sign-in/social?provider=google` | — | Only when Google env vars are set |

Rate limit: 30 requests/minute per IP (`AUTH_IP_RATE_LIMIT_MAX`).

### `GET /api/me`
Auth required.

```json
{ "user": { "id": "uuid", "email": "a@b.com", "emailVerified": true, "name": "Ada" } }
```

---

## Chats

All routes require a session. Every query is scoped to the current user.

### `POST /api/chats`
`{ "title": "New chat", "documentIds": ["uuid"] }` → `201 { id, title, pinned, documentIds }`.
Rejects documents that are not `ready` or not owned by the caller.

### `GET /api/chats`
Query: `q` (title contains, case-insensitive), `cursor`, `limit` (default 30, max 100).
→ `{ chats: [{ id, title, pinned, pinnedAt, documentIds, createdAt, updatedAt }], nextCursor }`.
Pinned chats come first, ordered by `pinnedAt`; the rest by `updatedAt` descending.
Pinned chats are returned on the first page only; use `nextCursor` for the rest.

### `GET /api/chats/:id`
→ `{ id, title, pinned, documentIds, documents }`. `404` for another user's chat.

### `GET /api/chats/:id/documents`
→ `{ documents: [{ id, name, status, errorCode, error, pageCount, tokenEstimate, sizeBytes }] }`.

### `PATCH /api/chats/:id`
`{ "title"?: string, "pinned"?: boolean }` → updated chat. Titles are trimmed, 1–80
characters, and cannot contain control characters. Pinning sets `pinnedAt`.

### `DELETE /api/chats/:id`
`204`. Idempotent: deleting an owned chat twice is a no-op. Removes the chat and its
messages. Documents linked only to this chat are deleted with their stored files; documents
shared with another chat are kept. A chat id owned by another user returns `404`.

### `POST /api/chats/:id/documents`
`{ "documentIds": ["uuid"] }` → `{ documentIds }`. Adds existing `ready` documents up to the
chat limit (5 free, 10 BYOK). Appends a `notice` message so the history stays understandable.

### `DELETE /api/chats/:id/documents/:documentId`
`204`. Removes the link only; the document itself remains in the library. Appends a `notice`
message.

---

## Messages

### `GET /api/chats/:id/messages`
→ `{ messages: [...] }` in ascending time order. Each message includes `id`, `chatId`,
`role`, `kind` (`question`, `doc_answer`, `not_in_doc`, `web_answer`, `notice`),
`statusTag` (`ANSWERED`, `PARTIAL`, `NOT_IN_DOC`, or `null`), `parentMessageId`, `content`,
`tokensIn`, `tokensOut`, `usedFreeBudget` and `createdAt`. Document answers fill `sources`;
web answers fill `webSources` (`[{ title, url }]`) and leave `sources` empty.

### `POST /api/chats/:id/messages`
Body `{ "content": "..." }`. Responds with `text/event-stream`:

```
event: status
data: {"type":"status","tag":"ANSWERED"}

event: delta
data: {"type":"delta","delta":"The ","text":"The "}

event: sources
data: {"type":"sources","sources":[{"n":1,"documentId":"…","fileName":"a.pdf","page":3,"snippet":"…"}]}

event: usage
data: {"type":"usage","tokensIn":1200,"tokensOut":180}

event: done
data: {"type":"done","messageId":"…","offerWebSearch":true}

event: error
data: {"type":"error","code":"KEY_REQUIRED","message":"…"}
```

A `: keep-alive` comment is sent periodically. Closing the connection aborts the provider call.

### `POST /api/messages/:id/web-search`
Only for an assistant message whose kind is `not_in_doc`. The user must click the button;
the API never searches automatically. Requires a verified email. Charges one free question
for server-key users; BYOK users are not charged.

Responds with `text/event-stream`:

```
event: delta
data: {"type":"delta","delta":"…"}

event: web_sources
data: {"type":"web_sources","items":[{"title":"…","url":"https://…"}]}

event: usage
data: {"type":"usage","tokensIn":900,"tokensOut":120}

event: done
data: {"type":"done","messageId":"…","freeQuestionsRemaining":7,"offerWebSearch":false}

event: error
data: {"type":"error","code":"SEARCH_PROVIDER_DOWN","message":"…"}
```

The answer is saved as `kind = "web_answer"` with `parent_message_id` set to the question and
`counted_as_question = true`. A second click replays the saved answer without searching or
charging again. A failed search refunds the reservation and does not cost a question.

Errors: `WEB_SEARCH_NOT_ALLOWED` (the message was answered from documents),
`QUOTA_EXHAUSTED_BYOK_REQUIRED`, `SERVER_BUSY_TRY_BYOK`, `SEARCH_PROVIDER_DOWN`,
`SEARCH_RATE_LIMITED`, `REQUEST_IN_PROGRESS`.

---

## Demo (no signup)

The demo uses a built-in sample document. Nothing is written to Postgres; the transcript is
kept in Redis (or memory in development) with a one-hour expiry and identified by a signed
`contexta_demo` cookie. No uploads, web search, or BYOK.

### `POST /api/demo/session`
Creates or refreshes the demo session cookie.
→ `{ anonId, document: { id, name }, messages, demoQuestionsRemaining, demoQuestionsCap }`.

### `GET /api/demo/session`
→ the same shape for an existing session, or `401 DEMO_SESSION_REQUIRED`.

### `DELETE /api/demo/session`
`204`. Clears the transcript and the cookie.

### `POST /api/demo/messages`
`{ "content": "..." }` → SSE stream using the same `status`, `delta`, `sources`, `usage`,
`done`, `error` events. `done.offerWebSearch` is always `false`; the UI shows a signup
prompt instead. Limited to `DEMO_DAILY_CAP` questions per IP per day
(`429 DEMO_LIMIT_REACHED`) and counts toward the global cap.

---

## Documents

All routes require a session and a verified email.

### `POST /api/documents`
`multipart/form-data`, one file per request, field name `file`.
Accepts PDF, DOCX, TXT up to 10 MB. The real type is decided by magic bytes.

→ `201 { id, status: "uploaded" }`

Errors: `VALIDATION_ERROR` (no file), `UNSUPPORTED_FILE_TYPE`, `FILE_TOO_LARGE`,
`DOC_LIMIT_REACHED` (5 per user), `RATE_LIMITED` (30 uploads/day).

### `GET /api/documents`
→ the caller's documents with `status`
(`uploaded|processing|ready|failed`, plus legacy `queued|parsing|embedding`).

### `GET /api/documents/:id`
→ `{ id, name, status, error, errorCode, pageCount, mime, sizeBytes }`.

### `DELETE /api/documents/:id`
`204`. Removes the row, pages, chunks, jobs and the stored file.

### `POST /api/documents/:id/retry`
Re-queues a failed document (maximum three attempts). → `202 { id, status: "uploaded" }`.

### `GET /api/documents/:id/summary`
→ `{ summary }` when one is stored.

### `POST /api/documents/:id/summary`
Generates and stores a summary. → `{ summary }`.

---

## Settings (BYOK)

### `PUT /api/settings/provider-key`
`{ "provider": "gemini|openai|anthropic", "apiKey": "..." }` → `204`.
The key is validated with a tiny provider call, encrypted with AES-256-GCM and never returned.

### `GET /api/settings/provider-key`
→ `[{ provider, last4, createdAt }]`. Never includes key material.

### `DELETE /api/settings/provider-key?provider=gemini`
`204`. Omitting `provider` removes all keys.

### `PUT /api/settings/llm-key`
`{ provider, model, apiKey, baseUrl? }` → `201 { key }`. `provider` is `gemini`,
`openai`, `anthropic` or `openai_compatible`. `baseUrl` is required for
`openai_compatible` and must be a public https URL. The key is validated with a read-only
provider call, encrypted with AES-256-GCM, and never returned.

### `GET /api/settings/llm-key`
→ `{ keys: [{ provider, model, baseUrl, keyLast4, createdAt, lastUsedAt }], suggestions }`.
Metadata only.

### `DELETE /api/settings/llm-key`
`204`. Removes the user's active BYOK key.

### `GET /api/settings/llm-models?provider=gemini`
→ `{ models: string[] }`. Advisory suggestions; a newer model id may be typed manually.

---

## Usage

### `GET /api/usage`
→ `{ freeTokensUsed, freeTokensCap, freeTokensRemaining, hasOwnKey, hasByokKey,
emailVerified, freeTierEligible, keyRequired, freeQuestionsUsed, freeQuestionsRemaining,
freeQuestionsCap, serverStatus: "ok" | "busy" }`.

---

## Account

### `GET /api/me/export`
Auth required. Downloads `contexta-export.json` with the profile, documents metadata, chats,
messages, provider-key metadata and usage events. It never includes document files, key
ciphertext, or API keys.

### `DELETE /api/me`
Auth required. Body `{ "password": "..." }` for password accounts, or `{ "confirm": "email" }`
for Google-only accounts. Deletes the user row (cascading sessions, chats, messages,
documents, pages, keys and usage), removes stored files, and sends a confirmation email.

Errors: `ACCOUNT_DELETE_CONFIRMATION_REQUIRED`, `FORBIDDEN` (wrong password), `NOT_FOUND`.

---

## Quotas and global limits

- `LIMITS.FREE_QUESTIONS_PER_USER` (10) free server-key questions per verified user.
- `LIMITS.WEB_SEARCH_COST_IN_QUESTIONS` (1) extra question per web search.
- `GLOBAL_DAILY_QUESTION_CAP` caps server-key questions, web searches and demo questions per
  UTC day. Production boot fails if it is unset; `0` disables it locally.
- A BYOK key bypasses the free quota and the global cap.
- `SERVER_BUSY_TRY_BYOK` is returned when the global cap or the circuit breaker is active.
- `REQUEST_IN_PROGRESS` is returned while the same user already has a question streaming.

---

## Error codes

`VALIDATION_ERROR` · `UNAUTHORIZED` · `FORBIDDEN` · `EMAIL_NOT_VERIFIED` · `NOT_FOUND` ·
`CONFLICT` · `KEY_REQUIRED` · `RATE_LIMITED` · `PROVIDER_KEY_INVALID` ·
`PROVIDER_UNAVAILABLE` · `INTERNAL_ERROR` · `DOC_LIMIT_REACHED` · `DOC_TOO_MANY_PAGES` ·
`PRIVACY_ACK_REQUIRED` · `CHAT_CONTEXT_FULL` · `DOCS_STILL_PROCESSING` ·
`NO_READY_DOCUMENTS` · `LLM_KEY_INVALID` · `LLM_RATE_LIMITED` · `LLM_MODEL_NOT_FOUND` ·
`LLM_CONTEXT_TOO_LONG` · `LLM_PROVIDER_DOWN` · `LLM_BLOCKED_CONTENT` ·
`WEB_SEARCH_NOT_ALLOWED` · `SEARCH_PROVIDER_DOWN` · `SEARCH_RATE_LIMITED` ·
`QUOTA_EXHAUSTED_BYOK_REQUIRED` · `SERVER_BUSY_TRY_BYOK` · `REQUEST_IN_PROGRESS` ·
`DEMO_SESSION_REQUIRED` · `DEMO_LIMIT_REACHED` · `ACCOUNT_DELETE_CONFIRMATION_REQUIRED`
