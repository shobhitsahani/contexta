"use client";

import * as React from "react";
import { FileText, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export type AnalyzingStep = "uploading" | "reading" | "analyzing";

interface AnalyzingCardProps {
  fileName: string;
  fileSizeBytes?: number;
  step: AnalyzingStep;
  progress?: number;
  onCancel?: () => void;
  className?: string;
}

const STEPS: Array<{ id: AnalyzingStep; label: string }> = [
  { id: "uploading", label: "Uploading" },
  { id: "reading", label: "Reading" },
  { id: "analyzing", label: "Analyzing" },
];

import { formatFileSize } from "@/lib/file-validation";
export { formatFileSize } from "@/lib/file-validation";

export function AnalyzingCard({
  fileName,
  fileSizeBytes,
  step,
  progress,
  onCancel,
  className,
}: AnalyzingCardProps) {
  const stepIndex = STEPS.findIndex((s) => s.id === step);
  const computedProgress =
    progress ?? (step === "uploading" ? 28 : step === "reading" ? 64 : 88);

  return (
    <div
      aria-live="polite"
      aria-busy="true"
      className={cn(
        "rounded-[24px] border border-[var(--border)] bg-[var(--surface)] p-6 shadow-apple animate-fade-up",
        className,
      )}
    >
      {/* File Header + Cancel */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-[var(--accent-tint)] text-[var(--accent)]">
            <FileText className="h-5 w-5" strokeWidth={1.5} />
          </div>
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold text-[var(--text-primary)]">
              {fileName}
            </p>
            <p className="text-[13px] text-[var(--text-secondary)]">
              {formatFileSize(fileSizeBytes)} &middot; Preparing brief
            </p>
          </div>
        </div>

        {onCancel && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onCancel}
            aria-label="Cancel analysis"
            className="text-[var(--text-secondary)]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
            <span>Cancel</span>
          </Button>
        )}
      </div>

      {/* Progress Bar */}
      <div className="mt-5">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-secondary)]">
          <div
            className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-300 ease-apple"
            style={{ width: `${computedProgress}%` }}
          />
        </div>

        {/* Step Labels */}
        <div className="mt-3 grid grid-cols-3 gap-2">
          {STEPS.map((s, idx) => {
            const done = idx < stepIndex;
            const active = idx === stepIndex;
            return (
              <div
                key={s.id}
                className={cn(
                  "flex items-center gap-1.5 text-[13px]",
                  done && "text-[var(--success)] font-medium",
                  active && "text-[var(--accent)] font-medium",
                  !done && !active && "text-[var(--text-tertiary)]",
                )}
              >
                <span
                  className={cn(
                    "flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px]",
                    done && "bg-[var(--success)] text-white",
                    active && "border border-[var(--accent)] bg-[var(--accent-tint)]",
                    !done && !active && "border border-[var(--border)]",
                  )}
                >
                  {done ? (
                    <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                  ) : active ? (
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)] animate-pulse" />
                  ) : null}
                </span>
                <span className="truncate">{s.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Brief Skeleton Shimmer */}
      <div className="mt-6 space-y-4 border-t border-[var(--border)] pt-5">
        <div className="space-y-2">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-3.5 w-20" />
          <Skeleton className="h-3.5 w-4/5" />
          <Skeleton className="h-3.5 w-3/4" />
        </div>
        <div className="flex gap-2 pt-1">
          <Skeleton className="h-6 w-20 rounded-full" />
          <Skeleton className="h-6 w-24 rounded-full" />
          <Skeleton className="h-6 w-16 rounded-full" />
        </div>
      </div>
    </div>
  );
}
