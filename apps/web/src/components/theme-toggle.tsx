"use client";

import { Sun, Moon } from "lucide-react";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

interface ThemeToggleProps {
  className?: string;
  showLabel?: boolean;
}

export function ThemeToggle({ className, showLabel = false }: ThemeToggleProps) {
  const { theme, toggle } = useTheme();
  const next = theme === "dark" ? "light" : "dark";

  return (
    <button
      type="button"
      onClick={() => toggle(next)}
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
      className={cn(
        "ring-focus inline-flex min-h-[36px] items-center justify-center gap-2 rounded-full px-2.5 text-[13px] font-medium text-[var(--text-muted)] transition-[background-color,color,transform] duration-150 hover:bg-[var(--surface-2)] hover:text-[var(--text)] enabled:active:scale-[0.96]",
        showLabel && "w-full justify-start px-3",
        className,
      )}
    >
      {/* Both icons stay mounted and cross-fade (scale 0.25, blur 4px);
          under reduced motion only the opacity fade runs. */}
      <span className="grid place-items-center">
        <span
          aria-hidden="true"
          className={cn(
            "[grid-area:1/1] transition-[opacity,filter,transform] duration-300 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:scale-100 motion-reduce:blur-[0px]",
            theme === "dark" ? "scale-100 opacity-100 blur-[0px]" : "scale-[0.25] opacity-0 blur-[4px]",
          )}
        >
          <Sun className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
        </span>
        <span
          aria-hidden="true"
          className={cn(
            "[grid-area:1/1] transition-[opacity,filter,transform] duration-300 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:scale-100 motion-reduce:blur-[0px]",
            theme === "dark" ? "scale-[0.25] opacity-0 blur-[4px]" : "scale-100 opacity-100 blur-[0px]",
          )}
        >
          <Moon className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
        </span>
      </span>
      {showLabel && <span>{theme === "dark" ? "Light mode" : "Dark mode"}</span>}
    </button>
  );
}
