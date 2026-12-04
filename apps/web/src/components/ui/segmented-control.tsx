"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
}

interface SegmentedControlProps<T extends string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  size?: "sm" | "md";
  className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = "md",
  className,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--bg-secondary)] p-1 gap-0.5",
        className,
      )}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              "inline-flex items-center justify-center gap-1.5 rounded-full font-medium transition-[background-color,color,transform] duration-200 ease-apple active:scale-[0.98] whitespace-nowrap",
              size === "sm" ? "min-h-[30px] px-3 text-[13px]" : "min-h-[36px] px-3.5 text-[13px]",
              selected
                ? "bg-[var(--surface)] text-[var(--text-primary)] shadow-apple border border-[var(--border)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent",
            )}
          >
            {option.icon}
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
