# Contexta UI/UX Spec: black and purple, ChatGPT/Claude-style

For Shobhit. This replaces the design rules in Phase 10 of the build prompt. Paste Section 12 to your agent when you reach Phase 10. Section 12 also installs the Emil Kowalski interface skill and the transitions.dev skill (for chat box loading skeletons) before the UI work starts.

## 1. Design principles

- Familiar first. If ChatGPT or Claude does it a certain way, do it that way unless there is a reason not to. Users already know the patterns.
- Black and purple identity. Near-black surfaces, one violet accent, nothing else loud.
- Calm and minimal. Thin 1px lines, lots of space, no heavy shadows, no gradients except one subtle brand touch on the logo.
- The document is the hero. Everything on screen should make it obvious which answers come from the documents and which come from the web.
- Plain, warm wording. No jargon.

## 2. Theme tokens

Dark is the default theme (it carries the black and purple identity). A light theme exists and is switched from the user menu. Both must meet WCAG AA contrast; the agent must run a contrast checker on every text and background pair and fix failures.

```css
:root[data-theme='dark'] {
  --bg: #0b0b0f;
  --surface: #121218;
  --surface-2: #1a1a22;
  --border: #26262f;
  --text: #ececf1;
  --text-muted: #9a9aa8;
  --accent: #8b5cf6;
  --accent-strong: #7c3aed;      /* filled buttons, white text on top */
  --accent-text: #a78bfa;        /* links and small accent text */
  --accent-soft: rgba(139, 92, 246, 0.14);
  --user-bubble: #1c1a2b;
  --web-bg: #1C1E23;             /* ice-slate card surface */
  --web-border: rgba(143, 164, 181, 0.28);
  --web-label: #8FA4B5;          /* ice slate: header, icon, chips */
  --success: #22c55e;
  --danger: #ef4444;
  --focus-ring: #a78bfa;
}
:root[data-theme='light'] {
  --bg: #ffffff;
  --surface: #f7f7f9;
  --surface-2: #efeff4;
  --border: #e4e4eb;
  --text: #0f0f14;
  --text-muted: #6b6b7b;
  --accent: #7c3aed;
  --accent-strong: #6d28d9;
  --accent-text: #6d28d9;
  --accent-soft: rgba(124, 58, 237, 0.10);
  --user-bubble: #f1eefb;
  --web-bg: #eef2f6;
  --web-border: #c6d0da;
  --web-label: #4a5b70;
  --success: #15803d;
  --danger: #dc2626;
  --focus-ring: #6d28d9;
}
```

- Map these variables into the Tailwind config and the shadcn/ui theme variables so every component picks them up.
- Filled buttons use `--accent-strong` with white text. Plain `--accent` on text is not used for small text; use `--accent-text`.
- Respect `prefers-reduced-motion`. No flash of the wrong theme on load (`next-themes` with a blocking script).

## 3. Typography, shape, spacing

- Font: Inter (or the system font stack as fallback). Code: JetBrains Mono or the system monospace.
- Chat text 15px on desktop, 16px on mobile. Line height 1.65. Headings inside answers are modest (18px, 16px).
- Message column: centered, max width 720px.
- Radius: 12px for cards and dialogs, 24px for the composer, fully round for pills and the send button.
- Borders: 1px `--border`. No shadows in dark theme. A very light shadow on dialogs in light theme.
- Spacing scale: 4, 8, 12, 16, 24, 32, 48.

## 4. Layout

Desktop (1024px and up), three zones:

- Left sidebar, 260px, collapsible to hidden. Contents top to bottom: logo and wordmark, New chat button (outlined, with a plus icon), search field, Pinned section, chats grouped by Today, Yesterday, Previous 7 days, Older, and at the bottom the user menu (initial in a purple circle, name).
- Center: slim top bar with the chat title (click to rename), a documents button with a count badge on the right, then the message column, then the composer pinned to the bottom.
- Right documents panel, 320px, collapsible, closed by default. It slides in over 200ms. Opening it does not move the message column off center on wide screens; on narrower screens it overlays.

Tablet (640 to 1023px): sidebar is a drawer, documents panel overlays from the right.

Mobile (below 640px): sidebar is a drawer, documents panel is a bottom sheet, composer stays above the keyboard, touch targets at least 44px.

## 5. Screens

### Landing page (`/`)

- Black background, large tagline `AI that understands your context`, one line under it: `Upload your documents. Ask anything. Get answers from them, and know when they come from the web.`
- Two buttons: `Try the demo` (filled purple) and `Sign up` (outlined).
- A short three-step row (`Upload`, `Ask`, `Get answers`) and a small privacy note in the footer. One subtle purple glow behind the logo is allowed.

### Auth pages

- Centered card, 400px wide. Email, password, Continue with Google. Clear inline errors. Link to forgot password.
- After signup: a Check your email screen with a Resend link.

### Workspace, empty chat

- Only the tagline `AI that understands your context` (centered, muted) and the composer. Nothing else.

### Workspace, with a conversation

- Messages in the centered column, composer at the bottom, documents panel on demand.

### Settings (`/settings`)

- Tabs or sections: Account, Appearance (theme), API key, Data (export, delete account).

### Demo (`/demo`)

- Same workspace with the sample document attached and a small banner: `You are in the demo. Sign up to upload your own documents and search the web.`

## 6. Messages

- Your question: right-aligned bubble on `--user-bubble`, radius 18px, max width 80%, no avatar.
- Contexta answer from the documents: no bubble, plain text across the column, no avatar, no label. Below it, a row of small icon buttons (copy). On desktop they appear on hover; on mobile they are always visible.
- Markdown: headings, lists, tables (scroll horizontally inside their own box), inline code, code blocks with a copy button and syntax highlighting. Links open in a new tab with `rel="noopener noreferrer"`.
- Streaming: text appears as it arrives with a small blinking purple caret at the end. Before the first token, three pulsing dots. A Stop button replaces Send while streaming.
- Auto-scroll follows the stream unless the user scrolls up; then a round Scroll to bottom button appears above the composer.

### Not in your document

- Plain assistant text: `This isn't in your document.` Under it, the model's short note in muted text.
- Under that, an outlined purple pill button with a globe icon: `Search the web?`
- Nothing happens until it is clicked.

### Web answer card (recommended style)

- Appears directly under the question it answers, in the same column.
- Ice-slate card: `--web-bg` surface, 1px `--web-border`, radius 12px. Slate keeps the card clearly separate from the purple brand without reading as a warning state (amber is reserved for limits). Color is never the only cue: the globe icon and the label carry the meaning.
- Header row: globe icon, then the label `From the web, not your document` in `--web-label`. The label and icon mean it never relies on color alone.
- Source chips sit on a slate badge fill (`--web-label` mixed into `--web-bg`, `--web-border` outline); the active chip fills `--web-label` with `--bg` text.
- Body: the answer in normal text.
- Footer: a collapsible "N sources" list (icon stack + count); expanded rows show number, title and site, each opens in a new tab. Inline `[n]` citations in the body render as chips (icon + site/file) with a hover popover: exact quote, `< n / N >` pager, and the cited sentence lit while the rest dims. No remote images or favicons — local glyphs only.
- While loading: the card appears right away with a shimmering line and the text `Searching the web...`
- After a reload the saved card is shown again.

## 7. Composer

- One rounded box (24px) with a thin border, centered in the column, 720px max width.
- Left: paperclip button to attach files. Right: round purple send button with an arrow; it becomes a square Stop button while streaming.
- Auto-growing textarea from 1 to 8 lines. Enter sends, Shift+Enter makes a new line. Placeholder: `Ask about your documents`.
- Attached files show as chips above the text area inside the box: icon by type, truncated name, a spinner while reading, a check when ready, a red mark with Retry when failed, and an x to remove.
- Drag and drop anywhere on the page: a full-screen overlay with a dashed purple border and the text `Drop files to add them`.
- Pasting a file works too.
- The send button is disabled until at least one document is ready. A small muted hint explains why.
- Below the box, in small muted text: the quota chip (`7 free questions left`). At 2 or fewer it turns amber. At 0 it becomes a purple link, `Add your own key`. Users with their own key see `Using your key`.

## 8. Documents panel

- Header: Documents, the count, and a close button. An Add button below.
- Each document is a row: type icon, name, size and page count (page count shown as approximate for DOCX and TXT), status, and a remove button.
- Row menu has View text, which opens a read-only drawer with the extracted text so users can check what was read. This is my default choice because you did not pick one of the three options. Tell me if you want only a plain list.
- Limit shown at the bottom: `3 of 5 documents`. When the limit is reached and the user has no key, a small link says `Add your own key for more`.

## 9. Sidebar behavior

- Rows: title truncated to one line. On hover, a three-dot menu appears with Rename, Pin or Unpin, Delete.
- Rename is inline. Delete asks for confirmation in a small dialog with the chat title in it.
- Pinned chats sit at the top under a Pinned label.
- Search field filters by title as you type.
- Ctrl or Cmd plus K opens a command palette style search over chat titles.
- The active chat has a soft purple background (`--accent-soft`) and a thin purple bar on its left edge.

## 10. Dialogs and system states

- Privacy notice (first upload on the free tier): a dialog with the short notice and an `I understand` button.
- Out of free questions: a dialog titled `You have used your free questions`, with one purple button `Add your own key` and a quiet `Not now`.
- API key dialog: provider select, base URL (only for OpenAI-compatible), model field with suggestions, key field (password type, with show or hide), a Test button that shows success or the plain error, then Save. Short help text with where to get a key.
- Server busy: a calm banner above the composer with the same `Add your own key` action.
- Cold start: if the first request takes more than 3 seconds, show `Waking things up...` instead of an error.
- Offline: a thin banner at the top.
- Errors: toasts at the bottom center, plain language, using the code to text mapping in Appendix B of the build prompt. A failed answer shows a `Try again` link in the message itself.
- Empty states: no chats yet (a single line in the sidebar), no documents yet (a line in the panel).
- Loading: skeleton states built with the transitions.dev skeleton mode (`transitions-ui-generation`). Use it for the message area while an existing chat opens, the sidebar chat list, the documents panel rows, and the web card while it says `Searching the web`. Keep the three pulsing dots for the short wait before the first streamed token. The real content then replaces the skeleton in place with no layout jump. All skeleton motion turns off under `prefers-reduced-motion` and must never delay real content.

## 11. Motion, accessibility, shortcuts

- Motion: 150ms ease for hovers, 200ms for panel slides, 120ms fade for toasts. Everything respects `prefers-reduced-motion`.
- Keyboard: every control reachable by Tab with a visible 2px focus ring in `--focus-ring`. Dialogs trap focus and close on Escape. Icon buttons have aria-labels.
- Screen readers: the streaming answer sits in an `aria-live="polite"` region; the web card has a heading role with its label.
- Shortcuts: Ctrl or Cmd plus K (search chats), Ctrl or Cmd plus Shift plus O (new chat), Ctrl or Cmd plus B (toggle sidebar), Ctrl or Cmd plus Shift plus D (toggle documents panel), slash (focus the composer), Escape (close dialogs and panels). Show them in a small Keyboard shortcuts dialog from the user menu.
- Targets: contrast AA in both themes, 360px minimum width, axe checks in the end-to-end tests.

## 12. Prompt for your agent (replaces the Phase 10 design rules)

```
Phase 10 replacement. Use docs/ui-spec.md (the UI/UX spec) as the single source of truth for the interface. It overrides any design rule in the old Phase 10 text where they differ. In particular: dark theme is the default, there is a collapsible documents panel on the right, and message styling follows ChatGPT (my questions in a right-aligned bubble, answers as plain text).

Step 0, before 10a: install the UI design skill by running npx skills@latest add emilkowalski/skills, read what it adds, and apply it to every UI sub-step below. Then install a second skill by running npx skills add Jakubantalik/transitions.dev, which adds transitions-dev and transitions-ui-generation. Use its skeleton mode for the chat box loading skeletons described in Section 10 of the spec, and use its transitions for panels and dialogs, keeping the motion timings in the spec. If an install fails or a skill does not fit this stack, tell me and continue with the spec. Then work in these sub-steps, one at a time, and stop after each with a short report and what I should check:
10a  Theme and shell: CSS variables for both themes, Tailwind and shadcn mapping, theme toggle with no flash, app shell with sidebar, center column, documents panel (all empty).
10b  Sidebar: chat list with groups and pinned, search, rename, pin, delete, user menu, Ctrl or Cmd plus K.
10c  Composer and uploads: paperclip, drag and drop overlay, paste, file chips with statuses, privacy dialog, limits.
10d  Messages and streaming: bubbles, markdown, code blocks, caret, stop button, scroll behavior, copy, and the chat message skeleton for opening an existing chat.
10e  Not-in-document flow and the web answer card: Search the web button, loading card, final card with sources, saved card on reload.
10f  Documents panel: rows, View text drawer, limit display.
10g  Quota chip, out-of-questions dialog, API key dialog, server busy banner, settings pages.
10h  Landing page, auth pages, demo page.
10i  Polish: empty and loading states, motion, accessibility pass, axe checks, Playwright journey, Lighthouse report.

Rules: no backend changes (tell me if one is needed), every API error code maps to plain text from one shared file, never use color alone to carry meaning, check contrast for every token pair, and stop after each sub-step. Do not start the next sub-step until I say go.
```

## 13. Assumptions I made (please confirm or change)

1. Default theme is dark, even if the system is set to light. The toggle is in the user menu.
2. The web answer card is ice-slate (user override of the original amber recommendation).
3. The documents panel includes size, pages and a View text drawer.
4. No Regenerate button, no message editing, no thumbs up or down in v1. Copy only.
5. Font is Inter with system fallback.
6. Purple values are `#7c3aed` for buttons and `#8b5cf6` for accents. Change them in the token block and everything follows.
