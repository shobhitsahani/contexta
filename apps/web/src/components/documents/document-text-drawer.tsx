"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { type Document } from "@contexta/shared";
import { Copy, X } from "lucide-react";
import { Dialog, DialogOverlay, DialogPortal, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useCopy } from "@/lib/hooks";

interface DocumentTextDrawerProps {
  document: Document | null;
  text: string;
  loading: boolean;
  /** Passage to mark and scroll to (from a citation's "Jump to passage"). */
  highlightText?: string;
  onClose: () => void;
}

function findHighlight(text: string, highlight?: string): { start: number; length: number } | null {
  if (!highlight) return null;
  const direct = text.indexOf(highlight);
  if (direct >= 0) return { start: direct, length: highlight.length };

  // Snippets can end with "..." or "…"; match the leading clause instead.
  const cleaned = highlight.replace(/(?:\.\.\.|…)+$/, "").trim();
  const head = cleaned.slice(0, 80);
  if (head.length < 16) return null;
  const idx = text.indexOf(head);
  if (idx >= 0) return { start: idx, length: head.length };

  // Fall back to whitespace-normalized matching so wrapped PDF/DOCX lines match.
  const normChars: string[] = [];
  const origIndices: number[] = [];
  let inSpace = true;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (/\s/.test(ch)) {
      if (!inSpace) {
        normChars.push(" ");
        origIndices.push(i);
        inSpace = true;
      }
    } else {
      normChars.push(ch.toLowerCase());
      origIndices.push(i);
      inSpace = false;
    }
  }
  const normText = normChars.join("");
  const normQuery = cleaned.replace(/\s+/g, " ").trim().slice(0, 80).toLowerCase();
  if (normQuery.length < 16) return null;
  const matchPos = normText.indexOf(normQuery);
  if (matchPos < 0) return null;
  const start = origIndices[matchPos] ?? 0;
  const endIdx = origIndices[Math.min(matchPos + normQuery.length - 1, origIndices.length - 1)] ?? start;
  return { start, length: Math.max(1, endIdx - start + 1) };
}

export function DocumentTextDrawer({ document, text, loading, highlightText, onClose }: DocumentTextDrawerProps) {
  const { copied, copy } = useCopy();
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const markRef = React.useRef<HTMLElement | null>(null);
  const highlight = findHighlight(text, highlightText);

  React.useEffect(() => {
    if (document && scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [document?.id]);

  React.useEffect(() => {
    if (highlight && markRef.current) {
      markRef.current.scrollIntoView({ block: "center" });
    }
  }, [document?.id, text, highlight?.start]);

  return (
    <Dialog open={Boolean(document)} onOpenChange={(open) => !open && onClose()}>
      <DialogPortal>
        <DialogOverlay />
        <DialogPrimitive.Content
          className="panel-enter-sheet fixed bottom-0 right-0 z-50 flex max-h-[85dvh] w-full flex-col rounded-t-[16px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] shadow-dialog lg:bottom-0 lg:top-0 lg:h-dvh lg:max-h-none lg:w-[440px] lg:rounded-none lg:rounded-l-[12px] lg:border-y-0 lg:border-r-0"
          aria-describedby={undefined}
        >
          <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] p-4">
            <div className="min-w-0">
              <DialogTitle className="truncate text-[15px] font-semibold">
                {document?.name ?? "Document text"}
              </DialogTitle>
              <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                Read-only text, exactly as it was extracted.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void copy(text)}
                disabled={!text}
                aria-label={copied ? "Text copied" : "Copy document text"}
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                {copied ? "Copied" : "Copy"}
              </Button>
              <DialogPrimitive.Close
                aria-label="Close document text"
                className="ring-focus inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </DialogPrimitive.Close>
            </div>
          </div>

          <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto p-4">
            {loading ? (
              <div className="space-y-2" role="status">
                <span className="web-shimmer block w-3/4" />
                <span className="web-shimmer block w-full" />
                <span className="web-shimmer block w-5/6" />
              </div>
            ) : text ? (
              <pre className="whitespace-pre-wrap break-words font-sans text-[13px] leading-relaxed text-[var(--text)]">
                {highlight ? (
                  <>
                    {text.slice(0, highlight.start)}
                    <mark
                      ref={markRef}
                      className="rounded-[3px] bg-[var(--accent-soft)] px-px text-inherit"
                    >
                      {text.slice(highlight.start, highlight.start + highlight.length)}
                    </mark>
                    {text.slice(highlight.start + highlight.length)}
                  </>
                ) : (
                  text
                )}
              </pre>
            ) : (
              <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-3 text-[13px] leading-relaxed text-[var(--text-muted)]">
                The extracted text for this document isn’t stored in this browser. Documents
                uploaded here after this update keep a local preview. The server still reads the
                full text when answering.
              </div>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}
