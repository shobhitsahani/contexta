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
  onClose: () => void;
}

export function DocumentTextDrawer({ document, text, loading, onClose }: DocumentTextDrawerProps) {
  const { copied, copy } = useCopy();
  const scrollRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (document && scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [document?.id]);

  return (
    <Dialog open={Boolean(document)} onOpenChange={(open) => !open && onClose()}>
      <DialogPortal>
        <DialogOverlay />
        <DialogPrimitive.Content
          className="panel-enter fixed bottom-0 right-0 z-50 flex max-h-[85dvh] w-full flex-col rounded-t-[16px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] shadow-dialog focus:outline-none lg:bottom-0 lg:top-0 lg:h-dvh lg:max-h-none lg:w-[440px] lg:rounded-none lg:rounded-l-[12px] lg:border-y-0 lg:border-r-0"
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
                {text}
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
