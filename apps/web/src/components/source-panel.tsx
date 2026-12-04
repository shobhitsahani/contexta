"use client";

import * as React from "react";
import { type Source } from "@contexta/shared";
import { X, FileText, Copy, Check, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";
import { toast } from "sonner";

interface SourcePanelProps {
  open: boolean;
  source: Source | null;
  onClose: () => void;
}

export function SourcePanel({ open, source, onClose }: SourcePanelProps) {
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open || !source) return null;

  const handleCopy = async () => {
    if (!source.snippet) return;
    try {
      await navigator.clipboard.writeText(source.snippet);
      setCopied(true);
      toast.success("Excerpt copied");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Could not copy excerpt");
    }
  };

  return (
    <>
      {/* Mobile Backdrop */}
      <div
        className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm lg:hidden animate-fade-in"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Source Panel */}
      <aside
        role="region"
        aria-label="Source citation details"
        className="fixed bottom-0 left-0 right-0 max-h-[80vh] z-50 rounded-t-[24px] border-t border-[var(--border)] bg-[var(--surface)] shadow-apple lg:relative lg:inset-auto lg:z-10 lg:w-80 xl:w-96 lg:h-full lg:max-h-full lg:rounded-none lg:border-t-0 lg:border-l lg:shadow-none flex flex-col shrink-0 animate-fade-up"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)] shrink-0">
          <div className="flex items-center gap-2">
            <h2 className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">
              Source Citation
            </h2>
            <Badge variant="accent" className="font-mono">
              [{source.n}]
            </Badge>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] transition-colors"
            aria-label="Close source panel"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* File Metadata */}
          <div className="rounded-[16px] border border-[var(--border)] bg-[var(--bg-secondary)]/60 p-3.5">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[var(--accent-tint)] text-[var(--accent)] shrink-0">
                <FileText className="h-4 w-4" strokeWidth={1.5} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-medium text-[var(--text-primary)]" title={source.fileName}>
                  {source.fileName}
                </p>
                <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                  {source.page != null ? `Page ${source.page}` : "Document excerpt"}
                </p>
              </div>
            </div>
          </div>

          {/* Snippet */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[12px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                Referenced Passage
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--accent)] hover:opacity-80"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[var(--success)]" strokeWidth={1.5} />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <div className="rounded-[16px] border border-[var(--border)] bg-[var(--bg-secondary)]/50 p-4 text-[14px] leading-[1.6] text-[var(--text-primary)] select-text whitespace-pre-wrap break-words border-l-2 border-l-[var(--accent)]">
              {source.snippet}
            </div>
          </div>
        </div>

        <div className="p-4 border-t border-[var(--border)] shrink-0">
          <Link href="/documents" className="block w-full">
            <Button variant="outline" size="sm" className="w-full">
              <span>Open Document Library</span>
              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
            </Button>
          </Link>
        </div>
      </aside>
    </>
  );
}
