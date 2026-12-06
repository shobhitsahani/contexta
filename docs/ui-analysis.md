# Contexta UI/UX Analysis & Redesign Plan (Phase 1)

## 1. Installed Skills Check

Checked global and workspace skill directories (`~/.gemini/config/skills`, `~/.agents/skills`, `~/.claude/skills`, `.agents/skills`, `.gemini/skills`).

- **Installed skills found**: `anti-ai`, `caveman`, `ctx-doctor`, `ctx-stats`, `ctx-upgrade`, `find-skills`, `frontend-design`, `impeccable`, `manage-desktop-flows`, `megacave`, `stageshow`, `ultracave`, `vercel-react-best-practices`, `web-design-guidelines`.
- **Missing `emilkowalski/skills`**: `apple-design`, `prototype`, `pick-ui-library`, `emil-design-eng`, `animate`, `animation-performance`, `find-animation-opportunities`, `review-animations`, `improve-animations`, `learn-taste` are not installed in this environment. Proceeding without them while following all design tokens, principles, motion specs, and engineering rules defined in the project specification.

---

## 2. Current Repository Architecture (`apps/web`)

### Framework, Routing & Styling
- **Framework**: Next.js 15.2.0 (App Router), React 19, TypeScript 5.6.
- **Styling**: Tailwind CSS 3.4 with HSL CSS variables (`--background`, `--primary: 236 72% 59%` indigo, `--radius: 0.5rem`), `darkMode: "class"` + `data-theme`, `Inter` via `next/font/google`.
- **Installed UI Libraries**: `lucide-react` (icons), `clsx`, `tailwind-merge`, `zod`. No component primitives (Radix/Base UI), no toast library (Sonner), no dialog/drawer library, no dedicated markdown parser (`marked`/`react-markdown` absent — uses hand-rolled regex + `dangerouslySetInnerHTML`).
- **Routes**:
  - `/` (`src/app/page.tsx`) — Marketing landing page.
  - `/demo` (`src/app/demo/page.tsx`) — Unauthenticated interactive demo with hardcoded sample handbook.
  - `/(auth)/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify` — Auth pages.
  - `/(app)/dashboard` & `/(app)/dashboard/[chatId]` (`src/app/(app)/dashboard/page.tsx`) — Main chat workspace.
  - `/(app)/documents` (`src/app/(app)/documents/page.tsx`) — Document library, upload dropzone, outline, summary modal.
  - `/(app)/settings` (`src/app/(app)/settings/page.tsx`) — Free token usage meter & BYOK provider key management.

### State Management & Data Flows
- **State**: `AppContext` (`src/context/app-context.tsx`) persists `chats` and `documents` in `localStorage` and syncs with `chatsApi` / `documentsApi`. `dashboard/page.tsx` maintains local `chatMessages` map in `localStorage` and fetches `messagesApi.history` + `usageApi.get`.
- **File Upload & Analyzing**: Handled on `/documents` via `<input type="file">` + `onDrop` -> `documentsApi.upload(file)` (multipart `POST /documents`), then polling `documentsApi.get(id)` every 2s across `queued -> parsing -> embedding -> ready | failed`.
- **Summary / Brief**: Fetched via `documentsApi.summary(id)` (`GET /documents/:id/summary`) on `/documents`, rendered in a right-hand outline card and a custom fixed modal, with a "Discuss in chat" button that seeds `localStorage` and navigates to `/dashboard/[chatId]`.
- **LLM & Chat Streaming**: `messagesApi.send(chatId, { content }, opts)` calls `streamEvents()` (`POST /chats/:id/messages` SSE) and processes `delta`, `sources`, `usage`, `done`, `error` events. Falls back to `simulateLocalStream` with `getMockReply` when backend is unreachable.
- **BYOK & Free-Tier Limits**: `usageApi.get()` returns `{ freeTokensUsed, freeTokensCap, freeTokensRemaining, hasOwnKey, keyRequired }`. When `keyRequired && !hasOwnKey`, chat shows an amber banner and disables input, linking to `/settings`. Settings supports Gemini, OpenAI, and Anthropic keys (`PUT /settings/provider-key`, `DELETE /settings/provider-key`).

---

## 3. Screen & State Inventory

| Screen / State | Current Implementation | Status / Gaps |
|---|---|---|
| **Empty (No file / New chat)** | Split across `/` landing, `/documents` dropzone, and `/dashboard` pre-seeded with 4 mock docs & 3 mock chats | Core loop ("drop file -> brief -> chat") is fragmented across 2 separate routes (`/documents` vs `/dashboard`). |
| **Drag-over** | `DropZone` in `documents/page.tsx` changes border to `indigo-600`, `scale-[1.005]` | Only exists on `/documents`; not accessible directly from the main workspace. |
| **Uploading** | Spinner inside dropzone icon (`Clock animate-spin`), text `"Uploading document..."` | No upload progress bar, no cancel button, no file name/size preview during upload. |
| **Analyzing (queued/parsing/embedding)** | Small pulsing pill badge in document list; right-hand outline shows spinning clock | No step indicator (`Uploading -> Reading -> Analyzing`), no skeleton shimmer for brief, no cancel action. |
| **Brief Ready** | Hidden behind `/documents` outline panel + modal popup | Not integrated into the primary chat flow; uses `MOCK_OUTLINES` fallback; no key-entities section. |
| **Chat Idle** | Message list + 4 suggestion buttons + bottom `ChatInput` | Pre-populated with mock chats; no active file bar with quick replace/remove; no jump-to-latest button. |
| **Chat Streaming** | `"Streaming..."` pulsing badge on avatar; text appends via regex markdown | No streaming cursor; no stop-generation button; auto-scroll is absent/inconsistent; no smooth message fade-up. |
| **Error (Upload / Stream / Auth)** | Inline red box (`bg-destructive/10`) or silent fallback to mock reply | Stream errors can be swallowed by mock fallback; validation errors lack clear recovery actions; no toast notifications. |
| **Rate Limit / Missing API Key** | Amber banner above chat linking to `/settings`; `/settings` has inline progress bar | Forces full-page navigation away from chat instead of a clean settings dialog; raw error strings possible. |
| **Mobile Layout (360px–768px)** | `DashboardLayout` header + slide-over drawer; `SourcePanel` as fixed bottom sheet | Chat top header wraps awkwardly; `SourcePanel` uses abrupt mount without animation; `/documents` 12-col grid stacks long. |
| **Dark Mode** | `slate-950` (`222.2 84% 4.9%`) background + `indigo-600` primary + `slate-800` borders | Uses cool blue-slate instead of true neutral dark (`#000000` / `#1C1C1E`), heavy shadows in dark mode, inconsistent surface contrast. |

---

## 4. UX, Visual & Accessibility Audit

### UX & Hierarchy Problems
1. **Fragmented Core Loop**: Users cannot drop a file, watch it analyze, read the brief, and immediately chat in one cohesive workspace. Uploading lives in `/documents`, chatting lives in `/dashboard`, and summaries live in a modal.
2. **Weak Visual Hierarchy & Density**: `dashboard/page.tsx` (1,215 lines) and `documents/page.tsx` (855 lines) mix business logic, mock fixtures, and dense UI. Multiple competing borders, badges, and tiny `10px`/`11px` labels clutter the screen.
3. **No Stop Generation or Smart Auto-Scroll**: Streaming cannot be aborted from the UI (`ChatInput` has no stop button, and `AbortSignal` is never wired to UI controls), and users have no "Jump to latest" button when scrolled up.
4. **Abrupt State Transitions & Layout Shift**: `SourcePanel` and modals appear/disappear instantaneously without transitions. Message list empty state shows a `<Skeleton>` bar above `"Start a conversation"`, which looks like a stuck loader.
5. **Settings & Limits Friction**: Exhausting free tokens forces a full route change to `/settings` instead of an inline/modal settings sheet, losing workspace context. `window.confirm` is used for deleting keys.

### Visual & Token Inconsistencies
1. **Color System**: Mixes Tailwind `indigo-*`, `neutral-*`, `green-600`, `amber-*`, and HSL `--primary` (`236 72% 59%`) directly in components instead of semantic tokens.
2. **Typography**: Overuse of `text-[10px]`, `text-[11px]`, `text-xs` (12px) for primary UI copy; lacks the clean 15px/17px body hierarchy and tight display tracking.
3. **Radii & Borders**: Inconsistent radii (`rounded-md`, `rounded-lg`, `rounded-xl`, `rounded-2xl`) and heavy shadows (`shadow-xl`, `shadow-2xl`) even in dark mode.
4. **Hand-rolled Primitives**: Custom regex markdown parser (`MarkdownRenderer`), custom modal in `documents/page.tsx`, custom dropdown in `dashboard/page.tsx` (lacks click-outside / Escape handling).

### Accessibility Gaps
1. **Keyboard & Focus**: Custom dropdown (`docPickerOpen`) and summary modal lack focus trapping, Escape-to-close (except title edit), and `aria-expanded` / `role="dialog"`.
2. **Screen Readers**: No `aria-live="polite"` region for streaming responses or ingestion status updates (`Uploading -> Reading -> Analyzing`). Icon-only buttons (e.g. mobile drawer close `X`, delete key, modal close `X`) lack `aria-label`.
3. **Contrast & Touch Targets**: `text-[10px]` and `text-muted-foreground` on tinted backgrounds fall below WCAG AA contrast in places; many buttons are `h-6` (24px) or `h-7` (28px), well below the 44px touch target minimum.

---

## 5. Redesign Plan

### Phase 2: Prototype (Live Switcher)
Build **4 genuinely distinct layout directions** in a dedicated `/prototype` route behind a live segmented switcher (with light/dark toggle, state simulator for `drop -> analyzing -> brief -> chat -> error`, and sample data):
1. **Direction A — Centered Single Column**: Hero dropzone/brief card centered above a 720px chat column; calm, document-first reading flow.
2. **Direction B — Split Workspace**: Resizable/collapsible Brief panel on the left (title, summary, key points, entities, metadata) and focused Chat on the right.
3. **Direction C — Library Sidebar + Main Chat**: Persistent sleek file/chat history sidebar on the left, active brief & chat in the main canvas, source citation drawer on the right.
4. **Direction D — Minimal Immersive Chat**: Full-canvas chat with a compact, glassmorphic collapsible Brief pill/card pinned at the top.

### Phase 3: Production Build (Chosen Direction)
- **Design System**: Migrate `globals.css` and `tailwind.config.ts` to exact Apple-style CSS variable tokens (`--bg`, `--bg-secondary`, `--surface`, `--surface-elevated`, `--text-primary/secondary/tertiary`, `--border`, `--accent #0071E3 / #0A84FF`, `--success`, `--warning`, `--danger`), 8px spacing grid, 12px/18-24px/pill radii, and glassmorphism on top bar, sticky chat input, and floating panels.
- **Trusted UI Libraries**: Install lightweight, maintained primitives (e.g., `sonner` for toasts, `@radix-ui/react-dialog` for accessible modals/sheets, `react-markdown` + `remark-gfm` for safe markdown rendering, keeping `lucide-react` thin-stroke icons).
- **Unified Core Loop**: Seamless `Drop -> Analyzing (Uploading / Reading / Analyzing + skeleton) -> Brief (Summary, Key Points, Key Entities, Metadata, Copy) -> Chat (Streaming cursor, Stop button, Jump to latest, Clickable citations, Suggested follow-ups)` while preserving all existing API routes, SSE streaming, auth, and BYOK settings.

### Phase 4: Verify & Review
- Audit responsive breakpoints (`360px`, `768px`, `1280px+`) in light & dark mode, keyboard navigation, contrast, `prefers-reduced-motion`, animation performance, and write `DESIGN.md` + update `AGENTS.md`.
