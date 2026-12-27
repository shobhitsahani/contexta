"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Sparkles } from "lucide-react";
import { INSERT_PROMPT_EVENT } from "@/lib/prompts-skills";

const POPOVER_HALF_WIDTH = 72;
const VIEWPORT_MARGIN = 12;
const TOP_CLEARANCE = 60;
const VERTICAL_GAP = 10;

export interface PopoverCoords {
  top: number;
  left: number;
  placement: "above" | "below";
}

export function formatQuotedSelection(selectedText: string): string {
  const cleaned = selectedText.trim();
  const quoted = cleaned
    .split(/\r?\n/)
    .map((line) => (line.trim().length > 0 ? `> ${line.trim()}` : ">"))
    .join("\n");
  return `${quoted}\n\n`;
}

export function computePopoverPosition(
  rect: { top: number; bottom: number; left: number; width: number },
  viewportWidth: number,
): PopoverCoords {
  const centerX = rect.left + rect.width / 2;
  const minLeft = VIEWPORT_MARGIN + POPOVER_HALF_WIDTH;
  const maxLeft = Math.max(minLeft, viewportWidth - VIEWPORT_MARGIN - POPOVER_HALF_WIDTH);
  const left = Math.min(Math.max(centerX, minLeft), maxLeft);

  if (rect.top < TOP_CLEARANCE) {
    return {
      top: rect.bottom + VERTICAL_GAP,
      left,
      placement: "below",
    };
  }

  return {
    top: rect.top - VERTICAL_GAP,
    left,
    placement: "above",
  };
}

function isEditableOrModal(node: Node | null): boolean {
  if (!node) return false;
  const el =
    node.nodeType === Node.ELEMENT_NODE
      ? (node as Element)
      : node.parentElement;
  if (!el) return false;
  return Boolean(
    el.closest("input, textarea, select, [contenteditable='true'], [role='dialog']"),
  );
}

interface SelectionAskPopoverProps {
  containerRef: React.RefObject<HTMLElement | null>;
  scrollRef?: React.RefObject<HTMLElement | null>;
  disabled?: boolean;
  onAsk?: (selectedText: string) => void;
}

export function SelectionAskPopover({
  containerRef,
  scrollRef,
  disabled = false,
  onAsk,
}: SelectionAskPopoverProps) {
  const [state, setState] = React.useState<{
    text: string;
    coords: PopoverCoords;
  } | null>(null);
  const popoverRef = React.useRef<HTMLDivElement>(null);

  const clear = React.useCallback(() => setState(null), []);

  const readSelection = React.useCallback(() => {
    if (disabled) {
      setState(null);
      return;
    }
    const container = containerRef.current;
    if (!container) {
      setState(null);
      return;
    }

    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
      setState(null);
      return;
    }

    const text = selection.toString().trim();
    if (text.length < 2) {
      setState(null);
      return;
    }

    const { anchorNode, focusNode } = selection;
    if (
      !anchorNode ||
      !focusNode ||
      !container.contains(anchorNode) ||
      !container.contains(focusNode) ||
      isEditableOrModal(anchorNode) ||
      isEditableOrModal(focusNode)
    ) {
      setState(null);
      return;
    }

    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setState(null);
      return;
    }

    setState({
      text,
      coords: computePopoverPosition(rect, window.innerWidth),
    });
  }, [containerRef, disabled]);

  React.useEffect(() => {
    const handleMouseUp = (event: MouseEvent) => {
      if (popoverRef.current?.contains(event.target as Node)) return;
      requestAnimationFrame(readSelection);
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        clear();
        return;
      }
      if (event.shiftKey || event.key === "a") {
        requestAnimationFrame(readSelection);
      }
    };
    const handleSelectionChange = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.toString().trim()) {
        clear();
      }
    };
    const handleMouseDown = (event: MouseEvent) => {
      if (popoverRef.current?.contains(event.target as Node)) return;
      clear();
    };
    const handleDismiss = () => clear();

    const scrollEl = scrollRef?.current;
    document.addEventListener("mouseup", handleMouseUp);
    document.addEventListener("keyup", handleKeyUp);
    document.addEventListener("selectionchange", handleSelectionChange);
    document.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("resize", handleDismiss);
    scrollEl?.addEventListener("scroll", handleDismiss, { passive: true });

    return () => {
      document.removeEventListener("mouseup", handleMouseUp);
      document.removeEventListener("keyup", handleKeyUp);
      document.removeEventListener("selectionchange", handleSelectionChange);
      document.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("resize", handleDismiss);
      scrollEl?.removeEventListener("scroll", handleDismiss);
    };
  }, [clear, readSelection, scrollRef]);

  const handleClick = () => {
    if (!state) return;
    const selectedText = state.text;
    window.getSelection()?.removeAllRanges();
    setState(null);

    if (onAsk) {
      onAsk(selectedText);
      return;
    }

    const prompt = formatQuotedSelection(selectedText);
    window.dispatchEvent(
      new CustomEvent(INSERT_PROMPT_EVENT, { detail: { text: prompt } }),
    );
  };

  if (!state || typeof document === "undefined") {
    return null;
  }

  const transform =
    state.coords.placement === "above"
      ? "translate(-50%, -100%)"
      : "translate(-50%, 0)";

  return createPortal(
    <div
      ref={popoverRef}
      role="toolbar"
      aria-label="Ask Contexta about selected text"
      style={{
        position: "fixed",
        top: state.coords.top,
        left: state.coords.left,
        transform,
        zIndex: 60,
      }}
    >
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={handleClick}
        className="group ring-focus inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text)] shadow-[var(--shadow-menu)] transition-[transform,background-color,border-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-[var(--accent)] hover:bg-[var(--accent-strong)] hover:text-white active:scale-[0.97]"
      >
        <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)] transition-colors duration-150 group-hover:text-white" aria-hidden="true" />
        <span>Ask Contexta</span>
      </button>
    </div>,
    document.body,
  );
}
