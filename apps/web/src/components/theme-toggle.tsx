"use client";

import * as React from "react";
import { Sun, Moon } from "lucide-react";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

interface ThemeToggleProps {
  className?: string;
  showLabel?: boolean;
}

export function ThemeToggle({ className, showLabel = false }: ThemeToggleProps) {
  const { toggle, resolved } = useTheme();
  const nextTheme = resolved === "dark" ? "light" : "dark";

  return (
    <button
      type="button"
      onClick={() => toggle(nextTheme)}
      aria-label={`Switch to ${nextTheme} mode`}
      title={`Switch to ${nextTheme} mode`}
      className={cn(
        "inline-flex items-center justify-center gap-2 min-h-[40px] min-w-[40px] px-2.5 rounded-full text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-[background-color,color,transform] duration-200 ease-apple active:scale-[0.98]",
        className,
      )}
    >
      {resolved === "dark" ? (
        <Sun className="h-[18px] w-[18px]" strokeWidth={1.5} />
      ) : (
        <Moon className="h-[18px] w-[18px]" strokeWidth={1.5} />
      )}
      {showLabel && (
        <span>{resolved === "dark" ? "Light mode" : "Dark mode"}</span>
      )}
    </button>
  );
}
