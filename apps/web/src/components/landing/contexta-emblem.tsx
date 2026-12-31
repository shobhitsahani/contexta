import * as React from "react";

interface ContextaEmblemProps {
  size?: "sm" | "md";
}

/**
 * Custom geometric Contexta emblem: a violet `C` aperture framing an internal
 * document rectangle and a sky-cyan external web signal dot.
 */
export function ContextaEmblem({ size = "md" }: ContextaEmblemProps) {
  const px = size === "sm" ? 18 : 28;
  return (
    <span className={size === "sm" ? "lp-brand-mark sm" : "lp-brand-mark"} aria-hidden="true">
      <svg
        width={px}
        height={px}
        viewBox="4 4.5 27 27"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M26.5 10.6A11 11 0 1 0 26.5 25.4"
          stroke="var(--lp-doc)"
          strokeWidth="3.4"
          strokeLinecap="round"
        />
        <rect
          x="14"
          y="12"
          width="9"
          height="12"
          rx="1.8"
          stroke="var(--lp-ink)"
          strokeWidth="1.6"
        />
        <circle cx="27" cy="18" r="2.4" fill="var(--lp-web)" />
      </svg>
    </span>
  );
}
