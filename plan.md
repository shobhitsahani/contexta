# Orchestration Plan — Contexta UI/UX/Theme Revamp

**Objective:** Revamp the entire UI, UX and theme of `apps/web` into a calm, premium,
Apple-style production product. Preserve all existing functionality, routes and API calls.
No backend, database, or business-logic changes.

**Replaces:** the previous frontend-build orchestration (that objective is complete; its state
is archived below in `state.md`).

**Edit scope:** `apps/web/**`, `docs/**`, `DESIGN.md`, `AGENTS.md` (one line). Nothing else.

---

## Design contract

| Token group | Value |
|---|---|
| Type | `-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", Inter, "Segoe UI", Roboto, sans-serif` |
| Scale | 40–48/600/-0.02em · 24–28/600 · 17/600 · 17/400 (15 dense) · 13 |
| Light | `--bg #FFFFFF` `--bg-secondary #F5F5F7` `--text-primary #1D1D1F` `--text-secondary #6E6E73` `--text-tertiary #86868B` `--border rgba(0,0,0,.08)` `--accent #0071E3` |
| Dark | `--bg #000000` `--bg-secondary #1C1C1E` `--text-primary #F5F5F7` `--text-secondary #A1A1A6` `--text-tertiary #6E6E73` `--border rgba(255,255,255,.10)` `--accent #0A84FF` |
| Space | 4 8 12 16 24 32 48 64 96 |
| Radius | 8 / 12 / 18–24 / pill |
| Shadow | `0 8px 30px rgba(0,0,0,.08)`; borders instead of shadows in dark |
| Motion | `cubic-bezier(.25,.1,.25,1)`, 200–300ms, ease-out enter, transform/opacity only |
| Width | 1080 max content, 720 chat column |

---

## Streams

### S0 — Analysis (no code)
- **S0.1** Read repo: framework, routes, styling, state, upload, streaming, BYOK — *done*
- **S0.2** Screen/state inventory — *done*
- **S0.3** UX + a11y audit — *done*
- **S0.4** Write `docs/ui-analysis.md` — *done*
- **Gate G0:** user reviews analysis → Phase 2 authorised

### S1 — Prototype (Phase 2)
- **S1.1** Prototype harness: `/prototype` route, live switcher, shared mock brief + chat fixtures, token CSS for prototypes
- **S1.2** Variant A — centered column (brief above chat)
- **S1.3** Variant B — split view (brief left / chat right)
- **S1.4** Variant C — library sidebar + main area
- **S1.5** Variant D — immersive chat with collapsible brief card
- **S1.6** Each variant: drop zone, analyzing, brief, chat, one error state, light + dark
- **Gate G1:** user picks a direction → Phase 3

*Parallelism:* S1.2–S1.5 are independent files, dispatched as 4 children after S1.1 lands.

### S2 — Design foundation (Phase 3 start)
- **S2.1** `tokens.css` — colour/type/space/radius/shadow/motion variables, light + dark
- **S2.2** Tailwind config mapped to tokens (no palette escape hatches)
- **S2.3** Primitives: Button, Input, Field, Card, Badge, SegmentedControl, Switch, Skeleton, Separator
- **S2.4** Motion utilities: `useReducedMotion`, fade-up, collapse, press feedback
- **S2.5** Dialog + Toast host (`sonner`), focus trap
- **Done when:** a component gallery page renders every primitive in both themes with no hardcoded colour

### S3 — Core loop
- **S3.1** `DropZone` hero + compact, validation, drag feedback
- **S3.2** `AnalyzingSteps` — Uploading / Reading / Analyzing, progress, cancel, skeleton
- **S3.3** `BriefCard` — summary, key points, **key entities**, metadata, copy, collapse
- **S3.4** `Composer` — sticky pill, auto-grow, stop, Enter/Shift+Enter
- **S3.5** `MessageBubble` + `MessageList` — 75% max, copy, citations, streaming cursor, jump-to-latest
- **S3.6** `SourcePanel` — desktop side panel, mobile sheet with dialog semantics
- **S3.7** Workspace page wiring: empty → analyzing → brief + chat
- **Done when:** the full loop works at 360/768/1280 with mock data, light + dark

### S4 — Shell and secondary screens
- **S4.1** `AppShell` + glass `TopBar` + `Sidebar` (keyboard nav, scroll lock, focus)
- **S4.2** `/documents` library — upload, statuses, outline, empty/error states
- **S4.3** `/settings` — account, usage meter, BYOK key management, dialogs
- **S4.4** Auth screens (login, signup, verify, forgot, reset)
- **S4.5** Landing `/` + `/demo`
- **S4.6** `not-found`, loading, error boundaries
- **Done when:** no screen retains hardcoded palette classes

### S5 — Motion, a11y, responsive
- **S5.1** `find-animation-opportunities` pass (substitute: audit list) → justify each addition
- **S5.2** Implement justified motion only
- **S5.3** `review-animations` pass (strict) → fix flags
- **S5.4** Keyboard-only walkthrough, focus order, labels, `aria-live`
- **S5.5** Contrast audit both themes (AA)
- **S5.6** 360 / 768 / 1280 verification, no layout shift, touch targets ≥ 44px

### S6 — Verify and document
- **S6.1** `pnpm --filter @contexta/web typecheck`
- **S6.2** `pnpm --filter @contexta/web lint`
- **S6.3** `pnpm --filter @contexta/web build`
- **S6.4** `pnpm --filter @contexta/web test`
- **S6.5** `DESIGN.md` — rules + reasons
- **S6.6** `AGENTS.md` — add "Before building or changing UI, read DESIGN.md."
- **S6.7** Final report

---

## Dependencies

```
S0 ──G0──▶ S1 ──G1──▶ S2 ──▶ S3 ──┐
                          └▶ S4 ──┴──▶ S5 ──▶ S6
```

## Review gates

- **G0** — analysis approved (this message)
- **G1** — direction chosen by user; record in `state.md`
- **G2** — after S2: primitives gallery passes both themes, no palette leaks
- **G3** — after S3+S4: cross-screen consistency (one accent, one radius language, one spacing rhythm)
- **G4** — after S5: motion + a11y review clean
- **G5** — S6 green

## Acceptance criteria

- Every Phase-1 state has a designed view with one clear next action
- No hardcoded colours in `apps/web/src/**` (grep for palette utilities returns 0)
- Light and dark both designed; toggle persists; system default
- Keyboard-only operation of drop, brief, chat, settings
- `prefers-reduced-motion` respected
- typecheck · lint · build · tests all green
- Existing routes and API calls unchanged
