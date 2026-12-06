# Contexta Design System (`DESIGN.md`)

> Before building or changing UI, read this document. Every decision below exists to keep Contexta calm, spacious, legible, and fast.

## 1. Core Principles

- **Clarity**: Content (documents, briefs, answers, citations) comes first. Chrome and controls stay secondary.
- **Deference**: One primary action per screen or panel. Avoid competing borders, badges, or stacked shadows.
- **Depth**: Soft surfaces, hairline `1px` borders (`--border`), and subtle translucency (`.glass`) reserved strictly for the sticky top bar, sticky chat input, and floating controls.
- **Consistency**: Every color, radius, shadow, and easing curve comes from CSS variables in `apps/web/src/app/globals.css`. No hardcoded hex or Tailwind `indigo-*` / `slate-*` colors in components.

---

## 2. Color Tokens

| Token | Light | Dark | Purpose |
|---|---|---|---|
| `--bg` | `#FFFFFF` | `#000000` | Primary canvas background |
| `--bg-secondary` | `#F5F5F7` | `#1C1C1E` | Secondary surface, assistant bubbles, sidebar tint |
| `--surface` | `#FFFFFF` | `#1C1C1E` | Cards, panels, dialogs |
| `--surface-elevated` | `rgba(255,255,255,0.72)` | `rgba(28,28,30,0.72)` | `.glass` backdrop-blurred bars & sticky composer |
| `--text-primary` | `#1D1D1F` | `#F5F5F7` | Primary copy & headings |
| `--text-secondary` | `#6E6E73` | `#A1A1A6` | Supporting labels, metadata, captions |
| `--text-tertiary` | `#86868B` | `#6E6E73` | Placeholders, uppercase section labels, subtle icons |
| `--border` | `rgba(0,0,0,0.08)` | `rgba(255,255,255,0.10)` | Hairline 1px borders |
| `--accent` | `#0071E3` | `#0A84FF` | Single accent color (primary actions, user bubbles, active states) |
| `--success` | `#34C759` | `#30D158` | Ready states & verified keys |
| `--warning` | `#FF9F0A` | `#FF9F0A` | Quota warnings |
| `--danger` | `#FF3B30` | `#FF453A` | Validation & destructive actions |

**Why**: Neutral grays do 95% of the work so the single blue accent immediately signals interactivity. In dark mode, `--shadow-soft` is `none` because shadows disappear on `#000000`—surface contrast and hairline borders create separation instead.

---

## 3. Typography

- **Font stack**: `-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", var(--font-inter), "Inter", "Segoe UI", Roboto, sans-serif` with antialiased smoothing.
- **Weights**: `400`, `500`, `600` only (no heavy `700`/`800` weights).
- **Scale**:
  - Display / Hero: `40–48px` / `600` / tracking `-0.02em`
  - Page Title: `24–28px` / `600` / tracking `-0.02em`
  - Headline / Card Title: `17px` / `600`
  - Body: `15px` (dense workspace) to `17px` (marketing) / `400` / line-height `1.5`
  - Caption / Metadata: `12–13px`

---

## 4. Shape, Spacing & Layout

- **8px grid**: `4, 8, 12, 16, 24, 32, 48, 64, 96`.
- **Radii**: `8px` small controls, `12px` inputs & buttons, `18–24px` cards, panels, dialogs & dropzone, `9999px` (pill) for chips, segmented controls, and the chat composer.
- **Widths**: Max content width `1080px`; chat reading column `720px`; split brief panel `390–430px` on desktop (`lg+`), collapsible; mobile (`<lg`) uses a segmented `Brief | Chat` switcher.
- **Touch targets**: Minimum `44px` height on primary buttons and form inputs.

---

## 5. Motion & Performance

- **Curves**: `--ease-apple: cubic-bezier(0.25, 0.1, 0.25, 1)` for state transitions; `--ease-out: cubic-bezier(0.16, 1, 0.3, 1)` for entering elements (`200–300ms`).
- **GPU-only properties**: Animate `transform` and `opacity` only (e.g., `apple-fade-up`, `apple-shimmer` using `translateX`, `active:scale-[0.98]` press feedback). Never animate layout properties (`width`, `height`, `top`, `left`) except progress bar fill.
- **Reduced motion**: `@media (prefers-reduced-motion: reduce)` in `globals.css` collapses all animations and transitions.

---

## 6. Accessibility & Libraries

- **Trusted primitives**: `@radix-ui/react-dialog` for accessible modals/confirmations (no `window.confirm`), `sonner` for transient toasts, `react-markdown` + `remark-gfm` for safe markdown rendering, `lucide-react` (`strokeWidth={1.5}`) for consistent thin-stroke icons.
- **Focus & ARIA**: Global `:focus-visible` `3.5px` accent ring (`--accent-ring`), `aria-label` on all icon-only buttons, `aria-live="polite"` on analyzing status and streaming message lists, `role="alert"` on error banners.
