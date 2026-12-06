import * as React from "react";
import { cn } from "@/lib/utils";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "default" | "secondary" | "outline" | "ghost" | "destructive";
  size?: "default" | "sm" | "lg" | "icon";
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "default", size = "default", ...props }, ref) => {
    const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
      default:
        "bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] active:bg-[var(--accent-active)]",
      secondary:
        "bg-[var(--bg-secondary)] text-[var(--accent)] hover:opacity-90",
      outline:
        "border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]",
      ghost:
        "text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]",
      destructive:
        "bg-[var(--danger)] text-white hover:opacity-90",
    };

    const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
      default: "min-h-[44px] px-4 py-2 text-[15px] font-medium rounded-[12px]",
      sm: "min-h-[36px] px-3 py-1.5 text-[13px] font-medium rounded-[8px]",
      lg: "min-h-[48px] px-6 py-2.5 text-[17px] font-medium rounded-[12px]",
      icon: "min-h-[44px] min-w-[44px] p-0 rounded-[12px]",
    };

    return (
      <button
        ref={ref}
        className={cn(
          "inline-flex items-center justify-center gap-2 whitespace-nowrap select-none transition-[transform,background-color,opacity,border-color] duration-200 ease-apple active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45",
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
