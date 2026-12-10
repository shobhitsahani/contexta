import * as React from "react";
import { cn } from "@/lib/utils";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "default" | "secondary" | "outline" | "ghost" | "destructive" | "quiet";
  size?: "default" | "sm" | "lg" | "icon" | "icon-lg";
  /** Opt out of the press scale where the motion would distract. */
  static?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant = "default", size = "default", type = "button", static: isStatic = false, ...props },
    ref,
  ) => {
    const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
      default:
        "bg-[var(--accent-strong)] text-white hover:bg-[#6d28d9] disabled:bg-[var(--accent-strong)]",
      secondary:
        "bg-[var(--accent-soft)] text-[var(--accent-text)] hover:bg-[color-mix(in_srgb,var(--accent)_22%,transparent)]",
      outline:
        "border border-[var(--border)] bg-transparent text-[var(--text)] hover:bg-[var(--surface-2)]",
      ghost:
        "bg-transparent text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]",
      destructive: "bg-[var(--danger)] text-white hover:opacity-90",
      quiet: "bg-transparent text-[var(--text-muted)] hover:text-[var(--text)]",
    };

    const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
      default: "min-h-[40px] px-4 py-2 text-[14px] font-medium rounded-[10px] gap-2",
      sm: "min-h-[32px] px-2.5 py-1.5 text-[13px] font-medium rounded-[8px] gap-1.5",
      lg: "min-h-[48px] px-6 py-2.5 text-[15px] font-medium rounded-[12px] gap-2",
      icon: "h-9 w-9 min-h-[36px] min-w-[36px] p-0 rounded-full",
      "icon-lg": "h-11 w-11 min-h-[44px] min-w-[44px] p-0 rounded-full",
    };

    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          "inline-flex select-none items-center justify-center whitespace-nowrap transition-[background-color,color,border-color,transform,opacity] duration-150 ease-smooth disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45 aria-disabled:cursor-not-allowed",
          !isStatic && "enabled:active:scale-[0.96]",
          variants[variant],
          sizes[size],
          className,
        )}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";
