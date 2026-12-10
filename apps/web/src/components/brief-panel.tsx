"use client";

import * as React from "react";
import {
  FileText,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatFileSize } from "@/components/analyzing-card";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export interface BriefData {
  title: string;
  summary: string;
  keyPoints: string[];
  keyEntities: string[];
  sections?: Array<{
    title: string;
    pageStart?: number | null;
    pageEnd?: number | null;
    summary: string;
  }>;
  fileName: string;
  sizeBytes?: number | null;
  pageCount?: number | null;
}

interface BriefPanelProps {
  brief: BriefData;
  loading?: boolean;
  onReplaceFile?: () => void;
  onRemoveFile?: () => void;
  collapsible?: boolean;
  defaultCollapsed?: boolean;
  className?: string;
}

export function BriefPanel({
  brief,
  loading = false,
  onReplaceFile,
  onRemoveFile,
  collapsible = false,
  defaultCollapsed = false,
  className,
}: BriefPanelProps) {
  const [collapsed, setCollapsed] = React.useState(defaultCollapsed);
  const [sectionsExpanded, setSectionsExpanded] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const handleCopy = async () => {
    const lines = [
      `# ${brief.title}`,
      "",
      "## Summary",
      brief.summary,
      "",
      "## Key Points",
      ...brief.keyPoints.map((p) => `- ${p}`),
    ];
    if (brief.keyEntities.length > 0) {
      lines.push("", "## Key Entities", brief.keyEntities.join(", "));
    }
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      toast.success("Brief copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy brief");
    }
  };

  return (
    <section
      aria-label="Document brief"
      className={cn(
        "rounded-[24px] border border-[var(--border)] bg-[var(--surface)] shadow-apple overflow-hidden",
        className,
      )}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[var(--border)]">
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--accent-tint)] text-[var(--accent)]">
            <FileText className="h-5 w-5" strokeWidth={1.5} />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-[17px] font-semibold tracking-tight text-[var(--text-primary)]">
              {brief.title}
            </h2>
            <p className="mt-0.5 text-[13px] text-[var(--text-secondary)] truncate">
              {brief.fileName}
              {brief.sizeBytes ? ` · ${formatFileSize(brief.sizeBytes)}` : ""}
              {brief.pageCount ? ` · ${brief.pageCount} pages` : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleCopy}
            aria-label="Copy document brief"
            title="Copy brief"
          >
            {copied ? (
              <Check className="h-4 w-4 text-[var(--success)]" strokeWidth={1.5} />
            ) : (
              <Copy className="h-4 w-4" strokeWidth={1.5} />
            )}
            <span className="hidden sm:inline">{copied ? "Copied" : "Copy"}</span>
          </Button>

          {collapsible && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setCollapsed((v) => !v)}
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Expand brief" : "Collapse brief"}
            >
              {collapsed ? (
                <ChevronDown className="h-4 w-4" strokeWidth={1.5} />
              ) : (
                <ChevronUp className="h-4 w-4" strokeWidth={1.5} />
              )}
            </Button>
          )}
        </div>
      </div>

      {/* Body */}
      {!collapsed && (
        <div className="p-5 space-y-5">
          {loading ? (
            <div className="space-y-3 animate-pulse">
              <div className="h-3.5 w-20 rounded bg-[var(--bg-secondary)]" />
              <div className="h-4 w-full rounded bg-[var(--bg-secondary)]" />
              <div className="h-4 w-5/6 rounded bg-[var(--bg-secondary)]" />
            </div>
          ) : (
            <>
              {/* Summary */}
              <div>
                <h3 className="text-[12px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-1.5">
                  Summary
                </h3>
                <p className="text-[15px] leading-[1.55] text-[var(--text-primary)]">
                  {brief.summary}
                </p>
              </div>

              {/* Key Points */}
              {brief.keyPoints.length > 0 && (
                <div>
                  <h3 className="text-[12px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-2">
                    Key Points
                  </h3>
                  <ul className="space-y-2">
                    {brief.keyPoints.map((point, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 text-[14px] leading-[1.5] text-[var(--text-primary)]"
                      >
                        <span
                          className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]"
                          aria-hidden="true"
                        />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Key Entities */}
              {brief.keyEntities.length > 0 && (
                <div>
                  <h3 className="text-[12px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-2">
                    Key Entities
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {brief.keyEntities.map((entity) => (
                      <Badge key={entity} variant="default">
                        {entity}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              {/* Collapsible Long Sections */}
              {brief.sections && brief.sections.length > 0 && (
                <div className="border-t border-[var(--border)] pt-3">
                  <button
                    type="button"
                    onClick={() => setSectionsExpanded((v) => !v)}
                    aria-expanded={sectionsExpanded}
                    className="flex w-full items-center justify-between py-1 text-[13px] font-medium text-[var(--accent)] hover:opacity-80 transition-opacity"
                  >
                    <span>
                      {sectionsExpanded
                        ? "Hide section breakdown"
                        : `View ${brief.sections.length} section summaries`}
                    </span>
                    {sectionsExpanded ? (
                      <ChevronUp className="h-4 w-4" strokeWidth={1.5} />
                    ) : (
                      <ChevronDown className="h-4 w-4" strokeWidth={1.5} />
                    )}
                  </button>

                  {sectionsExpanded && (
                    <div className="mt-3 space-y-2.5 animate-fade-up">
                      {brief.sections.map((sec, idx) => (
                        <div
                          key={idx}
                          className="rounded-[12px] border border-[var(--border)] bg-[var(--bg-secondary)]/60 p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                              {sec.title}
                            </p>
                            {sec.pageStart != null && (
                              <span className="text-[12px] text-[var(--text-secondary)] shrink-0">
                                p.{sec.pageStart}
                                {sec.pageEnd && sec.pageEnd !== sec.pageStart
                                  ? `–${sec.pageEnd}`
                                  : ""}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                            {sec.summary}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* Replace / Remove Actions */}
          {(onReplaceFile || onRemoveFile) && (
            <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-4">
              {onReplaceFile && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={onReplaceFile}
                >
                  <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>Replace file</span>
                </Button>
              )}
              {onRemoveFile && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={onRemoveFile}
                  className="text-[var(--danger-text)] hover:bg-[var(--danger)]/10"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>Remove</span>
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
