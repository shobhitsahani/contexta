import * as React from "react";
import { cn } from "@/lib/utils";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "default" | "accent" | "success" | "warning" | "danger" | "outline";
}

export function Badge({ className, variant = "default", ...props }: BadgeProps) {
  const variants: Record<NonNullable<BadgeProps["variant"]>, string> = {
    default: "bg-[var(--bg-secondary)] text-[var(--text-secondary)] border border-[var(--border)]",
    accent: "bg-[var(--accent-tint)] text-[var(--accent)] border border-[var(--accent)]/20",
    success: "bg-[var(--success)]/12 text-[var(--success)] border border-[var(--success)]/20",
    warning: "bg-[var(--warning)]/12 text-[var(--warning)] border border-[var(--warning)]/25",
    danger: "bg-[var(--danger)]/12 text-[var(--danger-text)] border border-[var(--danger)]/20",
    outline: "bg-transparent text-[var(--text-secondary)] border border-[var(--border)]",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-medium leading-tight whitespace-nowrap",
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}
