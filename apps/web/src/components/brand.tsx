import Link from "next/link";
import { cn } from "@/lib/utils";

interface BrandProps {
  href?: string;
  showWordmark?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
  glow?: boolean;
}

const sizes = {
  sm: "h-6 w-6 text-[11px] rounded-[7px]",
  md: "h-8 w-8 text-[13px] rounded-[9px]",
  lg: "h-12 w-12 text-[19px] rounded-[14px]",
};

/** One violet accent, one subtle glow — the only gradient in the product. */
export function Brand({
  href = "/",
  showWordmark = true,
  size = "md",
  className,
  glow = false,
}: BrandProps) {
  const content = (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        aria-hidden="true"
        className={cn(
          "inline-flex shrink-0 items-center justify-center bg-gradient-to-br from-[#a78bfa] to-[var(--accent-strong)] font-semibold text-white",
          sizes[size],
        )}
      >
        C
      </span>
      {showWordmark && (
        <span className="text-[15px] font-semibold tracking-tight text-[var(--text)]">
          Contexta
        </span>
      )}
    </span>
  );

  if (!href) return content;

  return (
    <Link
      href={href}
      aria-label="Contexta home"
      className={cn("inline-flex rounded-md", glow && "brand-glow", "ring-focus")}
    >
      {content}
    </Link>
  );
}
