"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Loader2,
} from "lucide-react";
import {
  type CitationSource,
  citationForUrl,
  extractText,
  groupAdjacentByLabel,
  segmentCitations,
  sourceMonogram,
  splitPhraseHighlights,
  splitSentences,
  splitSnippetMatches,
} from "@/lib/citations";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Shared types & glyph                                                */
/* ------------------------------------------------------------------ */

export type CitationOrigin = "chip" | "link" | "row";

export interface CitationHandlers {
  activeN: number | null;
  activeOrigin?: CitationOrigin | null;
  onActivate: (n: number | null, origin?: CitationOrigin) => void;
  onJump?: (source: CitationSource) => void;
  webTone?: boolean;
  streaming?: boolean;
}

export function SourceGlyph({
  source,
  active = false,
  webTone = false,
  compact = false,
  className,
}: {
  source: CitationSource;
  active?: boolean;
  webTone?: boolean;
  compact?: boolean;
  className?: string;
}) {
  if (source.kind === "web") {
    return (
      <span
        aria-hidden="true"
        className={cn(
          "grid shrink-0 place-items-center rounded-[4px] font-semibold leading-none transition-colors duration-150",
          active
            ? webTone
              ? "bg-[var(--web-label)] text-[var(--bg)]"
              : "bg-[var(--accent-strong)] text-white"
            : webTone
              ? compact
                ? "bg-[color-mix(in_srgb,var(--web-label)_14%,var(--web-bg))] text-[var(--web-label)]"
                : "border border-[var(--web-border)] bg-[color-mix(in_srgb,var(--web-label)_12%,var(--web-bg))] text-[var(--web-label)]"
              : compact
                ? "bg-[var(--bg)] text-[var(--text)]"
                : "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]",
          className,
        )}
      >
        {sourceMonogram(source)}
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center rounded-[4px] transition-colors duration-150",
        active
          ? "bg-[var(--accent-strong)] text-white"
          : compact
            ? "bg-[var(--accent-soft)] text-[var(--accent-text)]"
            : "border border-[var(--border)] bg-[var(--surface)] text-[var(--accent-text)]",
        className,
      )}
    >
      <FileText className={compact ? "h-[78%] w-[78%]" : "h-[72%] w-[72%]"} strokeWidth={2.1} />
    </span>
  );
}

function ExactQuoteBadge({ webTone = false }: { webTone?: boolean }) {
  return (
    <span
      className={cn(
        "shrink-0 rounded-[6px] px-2 py-0.5 text-[11px] font-medium leading-tight",
        webTone
          ? "border border-[var(--web-border)] bg-[var(--web-bg)] text-[var(--web-label)]"
          : "bg-[var(--accent-soft)] text-[var(--accent-text)]",
      )}
    >
      Exact quote
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Shared per-message popover coordinator                              */
/* ------------------------------------------------------------------ */

interface PopoverCoords {
  x: number;
  y: number;
  originX: number;
  above: boolean;
  ax: number;
  ay: number;
}

interface PopoverDescriptor {
  id: string;
  kind: "chip" | "link";
  anchor: HTMLElement;
  coords: PopoverCoords;
  source: CitationSource;
  citations: CitationSource[];
  sentenceText?: string;
  webTone?: boolean;
  onJump?: (source: CitationSource) => void;
  onActivate: (n: number | null, origin?: CitationOrigin) => void;
}

interface PopoverContextValue {
  activeId: string | null;
  openPopover: (desc: Omit<PopoverDescriptor, "coords">) => void;
  openFromFocus: (desc: Omit<PopoverDescriptor, "coords">) => void;
  scheduleClose: (id?: string) => void;
  cancelClose: () => void;
  hardClose: (id?: string) => void;
  onAnchorBlur: (id: string, relatedTarget: EventTarget | null) => void;
  isFocusSuppressed: () => boolean;
}

const POPOVER_WIDTH = 332;
const PopoverCtx = React.createContext<PopoverContextValue | null>(null);

function measureAnchor(anchor: HTMLElement): PopoverCoords {
  const rect = anchor.getBoundingClientRect();
  const width = Math.min(POPOVER_WIDTH, window.innerWidth - 16);
  const x = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 8));
  const below = rect.bottom + 8;
  const above = below + 230 > window.innerHeight && rect.top > 230;
  const anchorCenter = rect.left + rect.width / 2;
  const originX = Math.round(Math.min(Math.max(16, anchorCenter - x), width - 16));
  return {
    x,
    y: above ? rect.top - 8 : below,
    originX,
    above,
    ax: rect.left,
    ay: rect.top,
  };
}

export function CitationPopoverProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<{
    desc: PopoverDescriptor;
    viewN: number;
    closing: boolean;
    instant: boolean;
  } | null>(null);

  const popoverRef = React.useRef<HTMLDivElement | null>(null);
  const leaveTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressFocusRef = React.useRef(false);
  const stateRef = React.useRef(state);
  stateRef.current = state;

  const clearTimers = React.useCallback(() => {
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
    if (closeTimer.current) clearTimeout(closeTimer.current);
    leaveTimer.current = null;
    closeTimer.current = null;
  }, []);

  React.useEffect(() => clearTimers, [clearTimers]);

  const hardClose = React.useCallback(
    (onlyId?: string) => {
      const current = stateRef.current;
      if (onlyId && current && current.desc.id !== onlyId) return;
      clearTimers();
      if (current) current.desc.onActivate(null);
      setState(null);
    },
    [clearTimers],
  );

  const startClose = React.useCallback(
    (onlyId?: string) => {
      const current = stateRef.current;
      if (!current) return;
      if (onlyId && current.desc.id !== onlyId) return;
      if (closeTimer.current) clearTimeout(closeTimer.current);
      setState((prev) => (prev ? { ...prev, closing: true } : null));
      closeTimer.current = setTimeout(() => {
        const latest = stateRef.current;
        if (latest) latest.desc.onActivate(null);
        setState(null);
        closeTimer.current = null;
      }, 120);
    },
    [],
  );

  const scheduleClose = React.useCallback(
    (onlyId?: string) => {
      if (leaveTimer.current) clearTimeout(leaveTimer.current);
      leaveTimer.current = setTimeout(() => {
        leaveTimer.current = null;
        startClose(onlyId);
      }, 150);
    },
    [startClose],
  );

  const openPopover = React.useCallback(
    (input: Omit<PopoverDescriptor, "coords">) => {
      clearTimers();
      const prev = stateRef.current;
      const instant = Boolean(prev && !prev.closing && prev.desc.id !== input.id);
      const coords = measureAnchor(input.anchor);
      input.onActivate(input.source.n, input.kind);
      setState({
        desc: { ...input, coords },
        viewN: input.source.n,
        closing: false,
        instant,
      });
    },
    [clearTimers],
  );

  const openFromFocus = React.useCallback(
    (input: Omit<PopoverDescriptor, "coords">) => {
      if (suppressFocusRef.current) {
        suppressFocusRef.current = false;
        return;
      }
      openPopover(input);
    },
    [openPopover],
  );

  const onAnchorBlur = React.useCallback(
    (id: string, relatedTarget: EventTarget | null) => {
      const current = stateRef.current;
      if (!current || current.desc.id !== id) return;
      const next = relatedTarget as Node | null;
      if (next && (popoverRef.current?.contains(next) || current.desc.anchor.contains(next))) return;
      hardClose(id);
    },
    [hardClose],
  );

  const isFocusSuppressed = React.useCallback(() => suppressFocusRef.current, []);

  // Scroll drift + Escape handling while a popover is open.
  React.useEffect(() => {
    if (!state) return;
    const { desc } = state;
    const onScroll = () => {
      const rect = desc.anchor.getBoundingClientRect();
      if (
        Math.abs(rect.left - desc.coords.ax) > 2 ||
        Math.abs(rect.top - desc.coords.ay) > 2
      ) {
        hardClose();
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        suppressFocusRef.current = true;
        const anchor = desc.anchor;
        hardClose();
        anchor.focus();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target) || desc.anchor.contains(target)) return;
      hardClose();
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [state, hardClose]);

  const ctx = React.useMemo<PopoverContextValue>(
    () => ({
      activeId: state && !state.closing ? state.desc.id : null,
      openPopover,
      openFromFocus,
      scheduleClose,
      cancelClose: clearTimers,
      hardClose,
      onAnchorBlur,
      isFocusSuppressed,
    }),
    [
      state,
      openPopover,
      openFromFocus,
      scheduleClose,
      clearTimers,
      hardClose,
      onAnchorBlur,
      isFocusSuppressed,
    ],
  );

  const stepSource = (delta: number) => {
    setState((prev) => {
      if (!prev) return prev;
      const list = prev.desc.citations;
      if (list.length <= 1) return prev;
      const curIndex = Math.max(0, list.findIndex((s) => s.n === prev.viewN));
      const next = list[(curIndex + delta + list.length) % list.length];
      if (!next) return prev;
      prev.desc.onActivate(next.n, prev.desc.kind);
      return { ...prev, viewN: next.n };
    });
  };

  let viewedSource = state?.desc.source ?? null;
  let viewedIndex = 0;
  if (state) {
    const idx = state.desc.citations.findIndex((s) => s.n === state.viewN);
    if (idx >= 0) {
      viewedIndex = idx;
      viewedSource = state.desc.citations[idx]!;
    }
  }

  return (
    <PopoverCtx.Provider value={ctx}>
      {children}
      {state &&
        viewedSource &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed left-0 top-0 z-50"
            style={{
              left: state.desc.coords.x,
              top: state.desc.coords.y,
              transform: state.desc.coords.above ? "translateY(-100%)" : undefined,
            }}
          >
            <div
              ref={popoverRef}
              role="dialog"
              aria-label={`Source ${viewedSource.n}: ${viewedSource.title}`}
              data-closing={state.closing || undefined}
              data-instant={state.instant || undefined}
              data-placement={state.desc.coords.above ? "top" : "bottom"}
              style={{ ["--origin-x" as string]: `${state.desc.coords.originX}px` }}
              onMouseEnter={() => {
                clearTimers();
                setState((prev) => (prev && prev.closing ? { ...prev, closing: false } : prev));
                state.desc.onActivate(viewedSource.n, state.desc.kind);
              }}
              onMouseLeave={() => scheduleClose(state.desc.id)}
              onBlur={(event) => {
                const next = event.relatedTarget as Node | null;
                if (
                  next &&
                  (popoverRef.current?.contains(next) || state.desc.anchor.contains(next))
                ) {
                  return;
                }
                hardClose(state.desc.id);
              }}
              className="citation-popover w-[332px] max-w-[calc(100vw-16px)] overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--surface)] text-left shadow-[var(--shadow-menu)]"
            >
              {state.desc.kind === "link" ? (
                <CitationLinkCard
                  source={viewedSource}
                  webTone={state.desc.webTone}
                  onJump={(src) => {
                    hardClose();
                    state.desc.onJump?.(src);
                  }}
                />
              ) : (
                <CitationCard
                  source={viewedSource}
                  index={viewedIndex}
                  total={state.desc.citations.length}
                  showPager
                  sentenceText={state.desc.sentenceText}
                  webTone={state.desc.webTone}
                  onPrev={() => stepSource(-1)}
                  onNext={() => stepSource(1)}
                  onJump={
                    state.desc.onJump
                      ? (src) => {
                          hardClose();
                          state.desc.onJump?.(src);
                        }
                      : undefined
                  }
                />
              )}
            </div>
          </div>,
          document.body,
        )}
    </PopoverCtx.Provider>
  );
}

/* ------------------------------------------------------------------ */
/* Popover cards                                                       */
/* ------------------------------------------------------------------ */

function HighlightedSnippet({
  snippet,
  sentenceText,
}: {
  snippet: string;
  sentenceText?: string;
}) {
  const parts = React.useMemo(
    () => splitSnippetMatches(snippet, sentenceText),
    [snippet, sentenceText],
  );
  return (
    <>
      {parts.map((part, idx) =>
        part.matched ? (
          <strong key={idx} className="font-semibold text-[var(--text)]">
            {part.text}
          </strong>
        ) : (
          <React.Fragment key={idx}>{part.text}</React.Fragment>
        ),
      )}
    </>
  );
}

function CitationCard({
  source,
  index,
  total,
  showPager,
  sentenceText,
  webTone = false,
  onPrev,
  onNext,
  onJump,
}: {
  source: CitationSource;
  index: number;
  total: number;
  showPager: boolean;
  sentenceText?: string;
  webTone?: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  onJump?: (source: CitationSource) => void;
}) {
  const headerMeta =
    source.kind === "web"
      ? source.domain
      : source.page != null
        ? `${source.label} · p. ${source.page}`
        : source.label;

  return (
    <>
      <div className="bg-[var(--surface)] p-3.5">
        <div className="flex items-center gap-2">
          <SourceGlyph source={source} active webTone={webTone} className="h-4 w-4 text-[10px]" />
          <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-[var(--text-muted)]">
            {headerMeta}
          </span>
          {source.snippet && <ExactQuoteBadge webTone={webTone} />}
        </div>
        <p className="mt-2 break-words text-[13.5px] font-semibold leading-snug text-[var(--text)]">
          {source.title}
        </p>
        {source.snippet && (
          <p className="mt-1.5 line-clamp-4 text-[13px] leading-relaxed text-[var(--text-muted)]">
            <HighlightedSnippet snippet={source.snippet} sentenceText={sentenceText} />
          </p>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--surface-2)]/70 px-3 py-2">
        {showPager && total > 1 ? (
          <div className="flex items-center gap-0.5" aria-label={`Source ${index + 1} of ${total}`}>
            <button
              type="button"
              onClick={onPrev}
              aria-label="Previous source"
              className="ring-focus inline-flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] transition-[background-color,color,transform] duration-150 hover:bg-[var(--surface)] hover:text-[var(--text)] enabled:active:scale-[0.96]"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <span className="min-w-[32px] text-center text-[12px] font-medium tabular-nums text-[var(--text-muted)]">
              {index + 1}/{total}
            </span>
            <button
              type="button"
              onClick={onNext}
              aria-label="Next source"
              className="ring-focus inline-flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] transition-[background-color,color,transform] duration-150 hover:bg-[var(--surface)] hover:text-[var(--text)] enabled:active:scale-[0.96]"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <span className="text-[11.5px] tabular-nums text-[var(--text-muted)]">
            Source {index + 1}
          </span>
        )}
        <div className="ml-auto">
          {source.kind === "web" && source.url ? (
            <a
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
              className="ring-focus inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[12px] font-medium text-[var(--text)] transition-colors duration-150 hover:border-[var(--accent)]/50 hover:bg-[var(--accent-soft)]"
            >
              Read post
              <ExternalLink className="h-3 w-3 text-[var(--text-muted)]" aria-hidden="true" />
            </a>
          ) : onJump ? (
            <button
              type="button"
              onClick={() => onJump(source)}
              className="ring-focus inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[12px] font-medium text-[var(--text)] transition-[background-color,border-color,transform] duration-150 hover:border-[var(--accent)]/50 hover:bg-[var(--accent-soft)] enabled:active:scale-[0.96]"
            >
              Jump to passage
              <ExternalLink className="h-3 w-3 text-[var(--text-muted)]" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>
    </>
  );
}

function CitationLinkCard({
  source,
  webTone = false,
  onJump,
}: {
  source: CitationSource;
  webTone?: boolean;
  onJump?: (source: CitationSource) => void;
}) {
  const subtitle =
    source.kind === "web"
      ? `${source.domain ?? "Web"} source`
      : source.page != null
        ? `Document · Page ${source.page}`
        : "Document excerpt";

  return (
    <>
      <div className="bg-[var(--surface)] p-3.5">
        <div className="flex items-start gap-2.5">
          <span
            aria-hidden="true"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)]"
          >
            <FileText className="h-4 w-4" strokeWidth={1.75} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="break-words text-[13.5px] font-semibold leading-snug text-[var(--text)]">
              {source.title}
            </p>
            <p className="mt-0.5 truncate text-[12px] text-[var(--text-muted)]">{subtitle}</p>
          </div>
        </div>
        {source.snippet && (
          <p className="mt-2.5 line-clamp-3 text-[13px] leading-relaxed text-[var(--text-muted)]">
            {source.snippet}
          </p>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--surface-2)]/70 px-3 py-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <SourceGlyph source={source} webTone={webTone} className="h-4 w-4 text-[9px]" />
          <span className="truncate text-[12px] font-medium text-[var(--text-muted)]">
            {source.kind === "web" ? source.domain : source.label}
          </span>
        </div>
        {source.kind === "web" && source.url ? (
          <a
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            className="ring-focus inline-flex shrink-0 items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[12px] font-medium text-[var(--text)] transition-colors duration-150 hover:border-[var(--accent)]/50 hover:bg-[var(--accent-soft)]"
          >
            Read post
            <ExternalLink className="h-3 w-3 text-[var(--text-muted)]" aria-hidden="true" />
          </a>
        ) : onJump ? (
          <button
            type="button"
            onClick={() => onJump(source)}
            className="ring-focus inline-flex shrink-0 items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[12px] font-medium text-[var(--text)] transition-[background-color,border-color,transform] duration-150 hover:border-[var(--accent)]/50 hover:bg-[var(--accent-soft)] enabled:active:scale-[0.96]"
          >
            Jump to passage
            <ExternalLink className="h-3 w-3 text-[var(--text-muted)]" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Inline chips (loading + resolved)                                   */
/* ------------------------------------------------------------------ */

function PendingCitationChip({
  count,
  tightLeft = false,
  tightRight = false,
}: {
  count: number;
  tightLeft?: boolean;
  tightRight?: boolean;
}) {
  return (
    <span
      role="status"
      aria-label={`Finding ${count === 1 ? "source" : `${count} sources`}`}
      className={cn(
        "inline-flex h-[20px] items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface-2)] px-1.5 align-[-4px]",
        tightLeft ? "ml-0" : "ml-1",
        tightRight ? "mr-0" : "mr-1",
      )}
    >
      <Loader2
        className="h-[11px] w-[11px] shrink-0 animate-spin text-[var(--text-muted)] motion-reduce:animate-none"
        aria-hidden="true"
      />
      <span className="skeleton-block h-[7px] w-[48px] rounded-full" aria-hidden="true" />
    </span>
  );
}

function CitationChip({
  group,
  citations,
  handlers,
  sentenceText,
  tightLeft = false,
  tightRight = false,
}: {
  group: { primary: CitationSource; extra: number };
  citations: CitationSource[];
  handlers: CitationHandlers;
  sentenceText?: string;
  tightLeft?: boolean;
  tightRight?: boolean;
}) {
  const { primary, extra } = group;
  const pop = React.useContext(PopoverCtx);
  const chipId = React.useId();
  const isOpen = pop?.activeId === chipId;
  const isLit = isOpen || handlers.activeN === primary.n;
  const webTone = Boolean(handlers.webTone);

  const descriptor = (anchor: HTMLElement) => ({
    id: chipId,
    kind: "chip" as const,
    anchor,
    source: primary,
    citations,
    sentenceText,
    webTone,
    onJump: handlers.onJump,
    onActivate: handlers.onActivate,
  });

  return (
    <button
      type="button"
      aria-label={`Source ${primary.n}: ${primary.title}${extra > 0 ? `, plus ${extra} more` : ""}`}
      aria-expanded={Boolean(isOpen)}
      onMouseEnter={(event) => {
        if (pop) {
          pop.openPopover(descriptor(event.currentTarget));
        } else {
          handlers.onActivate(primary.n, "chip");
        }
      }}
      onMouseLeave={() => {
        if (pop) {
          pop.scheduleClose(chipId);
        } else {
          handlers.onActivate(null);
        }
      }}
      onFocus={(event) => {
        if (pop) {
          pop.openFromFocus(descriptor(event.currentTarget));
        } else {
          handlers.onActivate(primary.n, "chip");
        }
      }}
      onBlur={(event) => {
        if (pop) {
          pop.onAnchorBlur(chipId, event.relatedTarget);
        } else {
          handlers.onActivate(null);
        }
      }}
      onClick={(event) => {
        if (!pop) {
          handlers.onActivate(primary.n, "chip");
          return;
        }
        if (isOpen) {
          pop.hardClose(chipId);
        } else {
          pop.openPopover(descriptor(event.currentTarget));
        }
      }}
      className={cn(
        "citation-chip-enter ring-focus inline-flex h-[20px] max-w-[190px] items-center gap-1.5 whitespace-nowrap rounded-[6px] border px-1.5 align-[-4px] text-[11.5px] font-medium leading-none transition-[background-color,border-color,color,transform] duration-150 enabled:active:scale-[0.96]",
        tightLeft ? "ml-0" : "ml-1",
        tightRight ? "mr-0" : "mr-1",
        isLit
          ? webTone
            ? "border-[var(--web-label)]/60 bg-[color-mix(in_srgb,var(--web-label)_16%,transparent)] text-[var(--text)]"
            : "border-[var(--accent)]/60 bg-[var(--accent-soft)] text-[var(--text)]"
          : webTone
            ? "border-[var(--web-border)] bg-[color-mix(in_srgb,var(--web-bg)_65%,var(--surface))] text-[var(--text-muted)] hover:text-[var(--text)]"
            : "border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)] hover:border-[var(--accent)]/50 hover:text-[var(--text)]",
      )}
    >
      <SourceGlyph
        source={primary}
        active={isLit}
        webTone={webTone}
        compact
        className="h-[14px] w-[14px] text-[8.5px]"
      />
      <span className="truncate">{primary.label}</span>
      {extra > 0 && (
        <span
          className={cn(
            "shrink-0 tabular-nums",
            isLit ? "text-[var(--text)]" : "text-[var(--text-muted)]",
          )}
        >
          +{extra}
        </span>
      )}
    </button>
  );
}

function CitationChipGroup({
  ns,
  byN,
  citations,
  handlers,
  sentenceText,
  tightLeft,
  tightRight,
}: {
  ns: number[];
  byN: Map<number, CitationSource>;
  citations: CitationSource[];
  handlers: CitationHandlers;
  sentenceText?: string;
  tightLeft?: boolean;
  tightRight?: boolean;
}) {
  const sources = ns.map((n) => byN.get(n)).filter((s): s is CitationSource => Boolean(s));
  const groups = groupAdjacentByLabel(sources);
  return (
    <>
      {groups.map((group, idx) => (
        <CitationChip
          key={group.primary.n}
          group={group}
          citations={citations}
          handlers={handlers}
          sentenceText={sentenceText}
          tightLeft={idx === 0 ? tightLeft : false}
          tightRight={idx === groups.length - 1 ? tightRight : false}
        />
      ))}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Inline cited link (markdown links matching a source)                */
/* ------------------------------------------------------------------ */

export function CitedLink({
  href,
  citation,
  citations,
  handlers,
  children,
}: {
  href?: string;
  citation: CitationSource | null;
  citations: CitationSource[];
  handlers: CitationHandlers;
  children: React.ReactNode;
}) {
  const pop = React.useContext(PopoverCtx);
  const linkId = React.useId();
  const isOpen = pop?.activeId === linkId;

  if (!citation || !href) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
        <span className="sr-only"> (opens in new tab)</span>
      </a>
    );
  }

  const descriptor = (anchor: HTMLElement) => ({
    id: linkId,
    kind: "link" as const,
    anchor,
    source: citation,
    citations,
    webTone: Boolean(handlers.webTone),
    onJump: handlers.onJump,
    onActivate: handlers.onActivate,
  });

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-expanded={Boolean(isOpen)}
      onMouseEnter={(event) => {
        if (pop) {
          pop.openPopover(descriptor(event.currentTarget));
        } else {
          handlers.onActivate(citation.n, "link");
        }
      }}
      onMouseLeave={() => {
        if (pop) {
          pop.scheduleClose(linkId);
        } else {
          handlers.onActivate(null);
        }
      }}
      onFocus={(event) => {
        if (pop) {
          pop.openFromFocus(descriptor(event.currentTarget));
        } else {
          handlers.onActivate(citation.n, "link");
        }
      }}
      onBlur={(event) => {
        if (pop) {
          pop.onAnchorBlur(linkId, event.relatedTarget);
        } else {
          handlers.onActivate(null);
        }
      }}
      onClick={() => handlers.onActivate(citation.n, "link")}
      className={cn(
        "!inline-flex items-center gap-1 rounded-[5px] px-1 -mx-0.5 font-medium !no-underline transition-colors duration-150",
        isOpen || handlers.activeN === citation.n
          ? "bg-[var(--accent-soft)] !text-[var(--text)]"
          : "!text-[var(--text)] hover:bg-[var(--surface-2)]",
      )}
    >
      <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
      <span>{children}</span>
      <span className="sr-only"> (opens in new tab)</span>
    </a>
  );
}

/* ------------------------------------------------------------------ */
/* Cited text walker: sentences, phrase highlights & inline chips      */
/* ------------------------------------------------------------------ */

interface CiteCtx {
  byN: Map<number, CitationSource>;
  validNs: Set<number>;
  citations: CitationSource[];
  activeN: number | null;
  activeOrigin: CitationOrigin | null;
  handlers: CitationHandlers;
  streaming: boolean;
  webTone: boolean;
}

const INLINE_TAGS = new Set([
  "strong",
  "em",
  "b",
  "i",
  "del",
  "s",
  "sub",
  "sup",
  "small",
  "mark",
  "span",
  "u",
]);

function renderPhraseText(
  text: string,
  highlightSnippet: string | undefined,
  webTone: boolean,
): React.ReactNode {
  if (!highlightSnippet) return text;
  const parts = splitPhraseHighlights(text, highlightSnippet);
  if (parts.length === 1 && !parts[0]!.highlighted) return text;
  return parts.map((part, idx) =>
    part.highlighted ? (
      <span
        key={idx}
        className="cite-phrase-match"
        data-web-tone={webTone ? "true" : undefined}
      >
        {part.text}
      </span>
    ) : (
      <React.Fragment key={idx}>{part.text}</React.Fragment>
    ),
  );
}

function renderSegmentedNodes(
  rawText: string,
  ctx: CiteCtx,
  sentencePlain: string,
  highlightSnippet: string | undefined,
  keyPrefix: string,
): React.ReactNode[] {
  const segments = segmentCitations(rawText, ctx.validNs, { pending: ctx.streaming });
  return segments.map((segment, i) => {
    if (segment.type === "text") {
      return (
        <React.Fragment key={`${keyPrefix}-t${i}`}>
          {renderPhraseText(segment.value, highlightSnippet, ctx.webTone)}
        </React.Fragment>
      );
    }
    const prev = segments[i - 1];
    const next = segments[i + 1];
    const tightLeft = !prev || (prev.type === "text" && /\s$/.test(prev.value));
    const tightRight = Boolean(next?.type === "text" && /^[.,!?;:)”’]/.test(next.value));
    if (segment.type === "pending") {
      return (
        <PendingCitationChip
          key={`${keyPrefix}-p${i}`}
          count={segment.ns.length}
          tightLeft={tightLeft}
          tightRight={tightRight}
        />
      );
    }
    return (
      <CitationChipGroup
        key={`${keyPrefix}-c${i}`}
        ns={segment.ns}
        byN={ctx.byN}
        citations={ctx.citations}
        handlers={ctx.handlers}
        sentenceText={sentencePlain}
        tightLeft={tightLeft}
        tightRight={tightRight}
      />
    );
  });
}

/** Collect markers inside an inline formatting element without splitting the sentence. */
function collectInlineCites(node: React.ReactNode, ctx: CiteCtx, cites: Set<number>): void {
  if (typeof node === "string" || typeof node === "number") {
    for (const match of String(node).matchAll(/\[(\d+)\]/g)) {
      const n = Number.parseInt(match[1]!, 10);
      if (ctx.validNs.has(n)) cites.add(n);
    }
    return;
  }
  if (Array.isArray(node)) {
    for (const child of node) collectInlineCites(child, ctx, cites);
    return;
  }
  if (React.isValidElement(node)) {
    const props = node.props as { href?: unknown; children?: React.ReactNode };
    if (typeof props.href === "string") {
      const matched = citationForUrl(ctx.citations, props.href);
      if (matched) cites.add(matched.n);
    }
    collectInlineCites(props.children, ctx, cites);
  }
}

function renderInlineElement(
  element: React.ReactElement<{ children?: React.ReactNode; href?: unknown }>,
  ctx: CiteCtx,
  sentencePlain: string,
  highlightSnippet: string | undefined,
  keyPrefix: string,
): React.ReactNode {
  if (element.type === "code" || element.type === "pre") {
    return React.cloneElement(element, { key: keyPrefix });
  }
  if (typeof element.props.href === "string") {
    return React.cloneElement(element, { key: keyPrefix });
  }
  const kids = React.Children.toArray(element.props.children).map((child, idx) => {
    if (typeof child === "string" || typeof child === "number") {
      return renderSegmentedNodes(
        String(child),
        ctx,
        sentencePlain,
        highlightSnippet,
        `${keyPrefix}-${idx}`,
      );
    }
    if (React.isValidElement(child)) {
      return renderInlineElement(
        child as React.ReactElement<{ children?: React.ReactNode; href?: unknown }>,
        ctx,
        sentencePlain,
        highlightSnippet,
        `${keyPrefix}-${idx}`,
      );
    }
    return child;
  });
  return React.cloneElement(element, { key: keyPrefix }, kids);
}

interface PendingSentenceItem {
  kind: "text";
  raw: string;
}
interface PendingElementItem {
  kind: "inline";
  element: React.ReactElement<{ children?: React.ReactNode; href?: unknown }>;
}

/**
 * Group consecutive text and inline-phrasing siblings (`strong`, `em`,
 * `code`, `a`) into unified sentence spans — so bold words inside a sentence
 * stay lit with the sentence instead of dimming separately.
 */
function renderSiblings(
  children: React.ReactNode[],
  ctx: CiteCtx,
  prefix: string,
): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let current: {
    items: Array<PendingSentenceItem | PendingElementItem>;
    cites: Set<number>;
    plain: string;
  } | null = null;
  let spanIndex = 0;

  const flush = () => {
    if (!current || current.items.length === 0) {
      current = null;
      return;
    }
    const bucket = current;
    current = null;
    const on = ctx.activeN !== null && bucket.cites.has(ctx.activeN);
    const activeSource =
      on && ctx.activeN !== null && ctx.activeOrigin === "chip"
        ? ctx.byN.get(ctx.activeN)
        : undefined;
    const highlightSnippet = activeSource?.snippet;
    const sentencePlain = bucket.plain.replace(/\[\d+\]/g, "").trim();
    const keyBase = `${prefix}-s${spanIndex++}`;

    out.push(
      <span key={keyBase} className={cn("cite-sentence", on && "cite-sentence-on")}>
        {bucket.items.map((item, idx) =>
          item.kind === "text"
            ? renderSegmentedNodes(
                item.raw,
                ctx,
                sentencePlain,
                highlightSnippet,
                `${keyBase}-${idx}`,
              )
            : renderInlineElement(
                item.element,
                ctx,
                sentencePlain,
                highlightSnippet,
                `${keyBase}-el${idx}`,
              ),
        )}
      </span>,
    );
  };

  const ensure = () => (current ??= { items: [], cites: new Set<number>(), plain: "" });

  children.forEach((child, i) => {
    if (typeof child === "string" || typeof child === "number") {
      const hasTrailingSibling = i < children.length - 1;
      const parts = splitSentences(String(child), hasTrailingSibling);
      parts.forEach((part, partIdx) => {
        const group = ensure();
        group.items.push({ kind: "text", raw: part.text });
        group.plain += part.text;
        for (const n of part.cites) {
          if (ctx.validNs.has(n)) group.cites.add(n);
        }
        if (partIdx < parts.length - 1) flush();
      });
      return;
    }
    if (React.isValidElement(child)) {
      const element = child as React.ReactElement<{
        children?: React.ReactNode;
        href?: unknown;
      }>;
      const href = element.props.href;
      if (typeof href === "string") {
        const group = ensure();
        const citation = citationForUrl(ctx.citations, href);
        if (citation) group.cites.add(citation.n);
        group.plain += extractText(element);
        group.items.push({ kind: "inline", element });
        return;
      }
      if (
        typeof element.type === "string" &&
        (INLINE_TAGS.has(element.type) || element.type === "code")
      ) {
        const group = ensure();
        collectInlineCites(element, ctx, group.cites);
        group.plain += extractText(element);
        group.items.push({ kind: "inline", element });
        return;
      }
      flush();
      out.push(...renderNode(element, ctx, `${prefix}-${i}`));
    }
  });
  flush();
  return out;
}

function renderNode(node: React.ReactNode, ctx: CiteCtx, prefix: string): React.ReactNode[] {
  if (typeof node === "string" || typeof node === "number") {
    return renderSiblings([String(node)], ctx, prefix);
  }
  if (Array.isArray(node)) {
    return renderSiblings(node, ctx, prefix);
  }
  if (React.isValidElement(node)) {
    const element = node as React.ReactElement<{ children?: React.ReactNode }>;
    if (element.type === "code" || element.type === "pre") return [element];
    return [
      React.cloneElement(element, { key: prefix }, renderNode(element.props.children, ctx, prefix)),
    ];
  }
  return [];
}

/**
 * Render markdown block children with `[n]` markers replaced by chips and
 * each sentence wrapped for hover highlighting. Also renders pending chips
 * for `[n]` markers while streaming before `sources` resolves.
 */
export function CitedText({
  children,
  citations,
  handlers,
}: {
  children: React.ReactNode;
  citations: CitationSource[];
  handlers: CitationHandlers;
}) {
  const streaming = Boolean(handlers.streaming);
  const webTone = Boolean(handlers.webTone);
  const ctx = React.useMemo<CiteCtx>(() => {
    const byN = new Map(citations.map((s) => [s.n, s]));
    return {
      byN,
      validNs: new Set(byN.keys()),
      citations,
      activeN: handlers.activeN,
      activeOrigin: handlers.activeOrigin ?? null,
      handlers,
      streaming,
      webTone,
    };
  }, [citations, handlers, streaming, webTone]);

  if (citations.length === 0 && !streaming) return <>{children}</>;
  return <>{renderNode(children, ctx, "c")}</>;
}

/* ------------------------------------------------------------------ */
/* Sources footer: streaming status + expandable numbered list         */
/* ------------------------------------------------------------------ */

export function FindingSources({ count = 0 }: { count?: number }) {
  const label =
    count > 0
      ? `Checking ${count} ${count === 1 ? "source" : "sources"}`
      : "Finding sources";
  return (
    <p role="status" className="flex items-center gap-1.5 text-[12.5px] text-[var(--text-muted)]">
      <Loader2
        className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none"
        aria-hidden="true"
      />
      <span>{label}</span>
    </p>
  );
}

/** Unique sources by chip label so the 3-icon stack mirrors distinct sites/docs. */
function uniquePreviewSources(citations: CitationSource[]): CitationSource[] {
  const seen = new Set<string>();
  const out: CitationSource[] = [];
  for (const source of citations) {
    const key = `${source.kind}:${source.label}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(source);
    if (out.length === 3) break;
  }
  return out;
}

export function SourcesFooter({
  citations,
  handlers,
  webTone = false,
  actions,
}: {
  citations: CitationSource[];
  handlers: CitationHandlers;
  /** Ice-slate hairline inside the web answer card. */
  webTone?: boolean;
  /** Message actions (e.g. Copy) kept pinned on the top header line. */
  actions?: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const panelId = React.useId();
  const preview = React.useMemo(() => uniquePreviewSources(citations), [citations]);

  if (citations.length === 0) return actions ? <div className="flex justify-end">{actions}</div> : null;

  const kind = citations[0]!.kind;

  return (
    <div
      className={cn(
        "w-full transition-[background-color,border-color] duration-150",
        open && !webTone && "rounded-[12px] border border-[var(--border)] bg-[var(--surface)]",
      )}
    >
      <div
        className={cn(
          "flex min-h-[30px] items-center justify-between gap-3",
          open && !webTone && "px-3 py-1.5",
        )}
      >
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
          className="ring-focus group/sources inline-flex min-h-[28px] items-center gap-2 rounded-[6px] py-0.5 pr-1.5 text-[12.5px] font-medium text-[var(--text-muted)] transition-colors duration-150 hover:text-[var(--text)]"
        >
          {!open && preview.length > 0 && (
            <span className="flex items-center" aria-hidden="true">
              {preview.map((source, i) => (
                <span
                  key={source.n}
                  className={cn(
                    "grid h-[18px] w-[18px] place-items-center rounded-[5px] ring-[1.5px]",
                    webTone ? "ring-[var(--web-bg)]" : "ring-[var(--bg)]",
                    i > 0 && "-ml-1",
                  )}
                  style={{ zIndex: 3 - i }}
                >
                  <SourceGlyph
                    source={source}
                    webTone={webTone}
                    className="h-[18px] w-[18px] rounded-[5px] text-[9px]"
                  />
                </span>
              ))}
            </span>
          )}
          <span>
            {citations.length} {citations.length === 1 ? "source" : "sources"}
          </span>
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 transition-transform duration-200 ease-[var(--ease-drawer)]",
              open && "rotate-180",
            )}
            aria-hidden="true"
          />
        </button>
        {actions && <div className="shrink-0">{actions}</div>}
      </div>

      <div
        className={cn(
          "grid transition-[grid-template-rows] duration-200 ease-[var(--ease-drawer)]",
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
      >
        <div className="overflow-hidden">
          <ul
            id={panelId}
            className={cn(
              "border-t p-1.5",
              webTone ? "mt-1 border-[var(--web-border)]" : "border-[var(--border)]",
            )}
          >
            {citations.map((source, idx) => {
              const active = handlers.activeN === source.n;
              const rowClass = cn(
                "ring-focus group/row flex w-full items-center gap-2.5 rounded-[8px] px-2 py-[7px] text-left transition-colors duration-150",
                webTone
                  ? "hover:bg-[color-mix(in_srgb,var(--web-label)_12%,transparent)]"
                  : "hover:bg-[var(--surface-2)]",
                active &&
                  (webTone
                    ? "bg-[color-mix(in_srgb,var(--web-label)_12%,transparent)]"
                    : "bg-[var(--surface-2)]"),
              );
              const rowEvents = {
                onMouseEnter: () => handlers.onActivate(source.n, "row"),
                onMouseLeave: () => handlers.onActivate(null),
                onFocus: () => handlers.onActivate(source.n, "row"),
                onBlur: () => handlers.onActivate(null),
              };
              const content = (
                <>
                  <span className="w-4 shrink-0 text-center text-[12px] tabular-nums text-[var(--text-muted)]">
                    {idx + 1}
                  </span>
                  <SourceGlyph
                    source={source}
                    active={active}
                    webTone={webTone}
                    className="h-[18px] w-[18px] text-[9px]"
                  />
                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-[var(--text)]">
                    {source.title}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
                    {kind === "web" ? (
                      <>
                        <span>{source.domain}</span>
                        <ExternalLink
                          className="h-3 w-3 opacity-0 transition-opacity duration-150 group-hover/row:opacity-100 group-focus-visible/row:opacity-100"
                          aria-hidden="true"
                        />
                      </>
                    ) : (
                      <>
                        {source.page != null && <span className="tabular-nums">p. {source.page}</span>}
                        {handlers.onJump && (
                          <ExternalLink
                            className="h-3 w-3 opacity-0 transition-opacity duration-150 group-hover/row:opacity-100 group-focus-visible/row:opacity-100"
                            aria-hidden="true"
                          />
                        )}
                      </>
                    )}
                  </span>
                </>
              );
              return (
                <li key={`${source.n}-${source.title}`}>
                  {kind === "web" && source.url ? (
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={rowClass}
                      aria-label={`Source ${source.n}: ${source.title} (opens in new tab)`}
                      {...rowEvents}
                    >
                      {content}
                    </a>
                  ) : (
                    <button
                      type="button"
                      className={rowClass}
                      aria-label={`Source ${source.n}: ${source.title}`}
                      onClick={() => {
                        handlers.onActivate(source.n, "row");
                        handlers.onJump?.(source);
                      }}
                      {...rowEvents}
                    >
                      {content}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}
