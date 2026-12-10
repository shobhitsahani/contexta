"use client";

import { AlertCircle, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface QuotaChipProps {
  hasOwnKey: boolean;
  remaining: number | null;
  onAddKey: () => void;
}

export function QuotaChip({ hasOwnKey, remaining, onAddKey }: QuotaChipProps) {
  if (hasOwnKey) {
    return (
      <p className="flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)]">
        <CheckCircle2 className="h-3 w-3 text-[var(--success)]" aria-hidden="true" />
        Using your key
      </p>
    );
  }

  if (remaining != null && remaining <= 0) {
    return (
      <p className="text-[11.5px] text-[var(--text-muted)]">
        <button
          type="button"
          onClick={onAddKey}
          className="ring-focus rounded font-medium text-[var(--accent-text)] underline-offset-2 hover:underline"
        >
          Add your own key
        </button>{" "}
        to keep asking.
      </p>
    );
  }

  const low = remaining != null && remaining <= 2;

  return (
    <p
      className={cn(
        "flex items-center gap-1.5 text-[11.5px]",
        low ? "text-[var(--warning)]" : "text-[var(--text-muted)]",
      )}
    >
      {low && <AlertCircle className="h-3 w-3" aria-hidden="true" />}
      <span className="tabular-nums">
        {remaining == null
          ? "Free questions apply"
          : `${remaining} free ${remaining === 1 ? "question" : "questions"} left`}
      </span>
    </p>
  );
}
