"use client";

import * as React from "react";
import { type Document } from "@contexta/shared";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Loader2,
  MoreHorizontal,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatFileSize, formatPageCount } from "@/lib/format";
import { cn } from "@/lib/utils";

interface DocumentsPanelProps {
  open: boolean;
  documents: Document[];
  limit: number;
  hasOwnKey: boolean;
  loading?: boolean;
  onClose: () => void;
  onAdd: () => void;
  onRemove: (document: Document) => void;
  onViewText: (document: Document) => void;
  onAddKey: () => void;
}

function typeLabel(doc: Document): string {
  const name = doc.name.toLowerCase();
  if (name.endsWith(".pdf") || doc.mime === "application/pdf") return "PDF";
  if (name.endsWith(".docx")) return "DOCX";
  if (name.endsWith(".txt") || doc.mime === "text/plain") return "TXT";
  return "FILE";
}

export function statusLabel(status: Document["status"]): { text: string; tone: "ok" | "busy" | "bad" } {
  switch (status) {
    case "ready":
      return { text: "Ready", tone: "ok" };
    case "failed":
      return { text: "Failed", tone: "bad" };
    case "parsing":
      return { text: "Reading", tone: "busy" };
    case "embedding":
      return { text: "Indexing", tone: "busy" };
    case "queued":
      return { text: "Queued", tone: "busy" };
    default:
      return { text: "Uploaded", tone: "busy" };
  }
}

function StatusMark({ status }: { status: Document["status"] }) {
  const label = statusLabel(status);
  const Icon = label.tone === "ok" ? CheckCircle2 : label.tone === "bad" ? AlertCircle : Loader2;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-[11.5px]",
        label.tone === "ok" && "text-[var(--success)]",
        label.tone === "bad" && "text-[var(--danger)]",
        label.tone === "busy" && "text-[var(--text-muted)]",
      )}
    >
      <Icon
        className={cn("h-3 w-3", label.tone === "busy" && status !== "uploaded" && "animate-spin")}
        aria-hidden="true"
      />
      {label.text}
    </span>
  );
}

export function DocumentsPanel({
  open,
  documents,
  limit,
  hasOwnKey,
  loading = false,
  onClose,
  onAdd,
  onRemove,
  onViewText,
  onAddKey,
}: DocumentsPanelProps) {
  const [menuFor, setMenuFor] = React.useState<string | null>(null);
  const closeRef = React.useRef<HTMLButtonElement>(null);
  const wasOpenRef = React.useRef(false);
  const atLimit = documents.length >= limit;

  React.useEffect(() => {
    if (!open) setMenuFor(null);
  }, [open]);

  React.useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      if (window.matchMedia("(max-width: 1023px)").matches) closeRef.current?.focus();
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      document.getElementById("documents-toggle")?.focus();
    }
  }, [open]);

  if (!open) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-[var(--overlay)] backdrop-blur-[2px] animate-fade-in lg:hidden"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        id="documents-panel"
        aria-label="Documents"
        className="panel-enter-sheet fixed bottom-0 right-0 z-50 flex max-h-[80dvh] w-full flex-col rounded-t-[16px] border border-[var(--border)] bg-[var(--bg)] lg:bottom-0 lg:top-0 lg:h-dvh lg:max-h-none lg:w-[320px] lg:rounded-none lg:rounded-l-[12px] lg:border-y-0 lg:border-r-0"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3">
          <div className="flex items-baseline gap-2">
            <h2 className="text-[14px] font-semibold text-[var(--text)]">Documents</h2>
            <span className="text-[12px] text-[var(--text-muted)]">{documents.length}</span>
          </div>
          <div className="flex items-center gap-1">
            <Button size="sm" variant="ghost" onClick={onAdd} disabled={atLimit && !hasOwnKey}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add
            </Button>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Close documents panel"
              className="ring-focus inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2.5">
          {loading ? (
            <div className="space-y-2 p-1" role="status">
              <span className="sr-only">Loading documents</span>
              {[0, 1, 2].map((row) => (
                <div key={row} className="flex items-center gap-2.5 rounded-[8px] border border-[var(--border)] p-2.5">
                  <span className="skeleton-block h-7 w-7 shrink-0 rounded-[6px]" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <span className="skeleton-block block h-3 w-3/4" />
                    <span className="skeleton-block block h-2.5 w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : documents.length === 0 ? (
            <p className="px-2 py-8 text-center text-[12.5px] leading-relaxed text-[var(--text-muted)]">
              No documents yet. Add a PDF, DOCX, or TXT file to get started.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {documents.map((doc) => (
                <li
                  key={doc.id}
                  className="group/doc relative rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2"
                >
                  <div className="flex items-start gap-2.5">
                    <span
                      aria-hidden="true"
                      className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] bg-[var(--accent-soft)] text-[9px] font-semibold text-[var(--accent-text)]"
                    >
                      {typeLabel(doc)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium text-[var(--text)]" title={doc.name}>
                        {doc.name}
                      </p>
                      <p className="mt-0.5 text-[11.5px] text-[var(--text-muted)]">
                        {formatFileSize(doc.sizeBytes)} · {formatPageCount(doc)}
                      </p>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <StatusMark status={doc.status} />
                        <button
                          id={`doc-options-${doc.id}`}
                          type="button"
                          onClick={() => setMenuFor((id) => (id === doc.id ? null : doc.id))}
                          aria-label={`Options for ${doc.name}`}
                          aria-expanded={menuFor === doc.id}
                          className="ring-focus inline-flex min-h-[24px] min-w-[24px] items-center justify-center rounded p-0.5 text-[var(--text-muted)] opacity-100 hover:text-[var(--text)] lg:opacity-0 lg:group-hover/doc:opacity-100 lg:group-focus-within/doc:opacity-100"
                        >
                          <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemove(doc)}
                      aria-label={`Remove ${doc.name}`}
                      className="ring-focus mt-0.5 inline-flex min-h-[24px] min-w-[24px] items-center justify-center rounded p-1 text-[var(--text-muted)] hover:text-[var(--danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  {doc.status === "failed" && doc.error && (
                    <p className="mt-1.5 rounded bg-[var(--danger-soft)] px-1.5 py-1 text-[11px] text-[var(--text)]">
                      {doc.error}
                    </p>
                  )}

                  {menuFor === doc.id && (
                    <div
                      onKeyDown={(event) => {
                        if (event.key === "Escape") {
                          event.stopPropagation();
                          setMenuFor(null);
                          document.getElementById(`doc-options-${doc.id}`)?.focus();
                        }
                      }}
                      className="absolute right-1 top-[calc(100%-2px)] z-30 w-36 overflow-hidden rounded-[8px] border border-[var(--border)] bg-[var(--surface)] py-1 shadow-menu animate-fade-in"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setMenuFor(null);
                          onViewText(doc);
                        }}
                        className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-[12.5px] text-[var(--text)] hover:bg-[var(--surface-2)]"
                      >
                        <FileText className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                        View text
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border-t border-[var(--border)] px-4 py-2.5">
          <p className="text-[11.5px] text-[var(--text-muted)]">
            {documents.length} of {limit} documents
          </p>
          {atLimit && !hasOwnKey && (
            <button
              type="button"
              onClick={onAddKey}
              className="ring-focus mt-0.5 rounded text-[11.5px] font-medium text-[var(--accent-text)] underline-offset-2 hover:underline"
            >
              Add your own key for more
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
