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
  sm: "h-6 w-6 rounded-[7px]",
  md: "h-8 w-8 rounded-[9px]",
  lg: "h-12 w-12 rounded-[14px]",
};

const iconPx = {
  sm: 18,
  md: 24,
  lg: 34,
};

/** Contexta geometric emblem: violet C aperture, document rectangle, and sky-cyan web dot. */
export function Brand({
  href = "/",
  showWordmark = true,
  size = "md",
  className,
  glow = false,
}: BrandProps) {
  const px = iconPx[size];
  const content = (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        aria-hidden="true"
        className={cn(
          "inline-flex shrink-0 items-center justify-center border border-[var(--border)] bg-[var(--surface)]",
          sizes[size],
        )}
      >
        <svg
          width={px}
          height={px}
          viewBox="4 4.5 27 27"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M26.5 10.6A11 11 0 1 0 26.5 25.4"
            stroke="#b4a4f7"
            strokeWidth="3.4"
            strokeLinecap="round"
          />
          <rect
            x="14"
            y="12"
            width="9"
            height="12"
            rx="1.8"
            stroke="currentColor"
            strokeWidth="1.6"
            className="text-[var(--text)]"
          />
          <circle cx="27" cy="18" r="2.4" fill="#38bdf8" />
        </svg>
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
