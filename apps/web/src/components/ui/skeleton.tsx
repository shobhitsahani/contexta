import { cn } from "@/lib/utils";

export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-[8px] bg-[var(--bg-secondary)] skeleton-shimmer",
        className,
      )}
      aria-hidden="true"
      {...props}
    />
  );
}
