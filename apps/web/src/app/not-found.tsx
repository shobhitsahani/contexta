import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg)] px-6 text-center text-[var(--text-primary)]">
      <p className="text-[13px] font-medium uppercase tracking-wider text-[var(--text-tertiary)]">
        404
      </p>
      <h1 className="mt-2 text-[28px] font-semibold tracking-[-0.02em]">
        Page not found
      </h1>
      <p className="mt-2 max-w-sm text-[15px] text-[var(--text-secondary)]">
        The page you&apos;re looking for doesn&apos;t exist or has been moved.
      </p>
      <Link href="/" className="mt-6">
        <Button>Return Home</Button>
      </Link>
    </div>
  );
}
