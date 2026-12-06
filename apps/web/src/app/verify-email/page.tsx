"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ThemeToggle } from "@/components/theme-toggle";

function VerifyEmailRedirect() {
  const params = useSearchParams();
  React.useEffect(() => {
    const query = params.toString();
    window.location.replace(`/verify${query ? `?${query}` : ""}`);
  }, [params]);
  return (
    <p className="text-[14px] text-[var(--text-secondary)]">
      Taking you to email verification...
    </p>
  );
}

/** Phase 10: /verify-email alias keeps old links working. */
export default function VerifyEmailPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg)] px-6 py-12">
      <div className="w-full max-w-md space-y-6 text-center">
        <Link href="/" className="text-[17px] font-semibold tracking-tight">
          Contexta
        </Link>
        <Suspense fallback={null}>
          <VerifyEmailRedirect />
        </Suspense>
        <div className="flex justify-center">
          <ThemeToggle />
        </div>
      </div>
    </main>
  );
}
