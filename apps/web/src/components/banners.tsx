"use client";

import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { useOnline } from "@/lib/hooks";

/** A thin, calm banner. Text carries the meaning; color is secondary. */
export function OfflineBanner() {
  const online = useOnline();

  return (
    <div
      role="status"
      className={
        online
          ? "sr-only"
          : "flex items-center justify-center gap-2 border-b border-[var(--border)] bg-[var(--warning-soft)] px-4 py-1.5 text-[12.5px] text-[var(--text)]"
      }
    >
      {!online && (
        <>
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[var(--warning)]" aria-hidden="true" />
          <span>You’re offline. Messages will send when you reconnect.</span>
        </>
      )}
    </div>
  );
}

export function ServerBusyBanner({
  active = true,
  onAddKey,
}: {
  active?: boolean;
  onAddKey: () => void;
}) {
  return (
    <div
      role="status"
      className={
        active
          ? "mx-auto mb-2 flex w-full max-w-message items-center justify-between gap-3 rounded-[10px] border border-[var(--border)] bg-[var(--warning-soft)] px-3.5 py-2 text-[12.5px] text-[var(--text)]"
          : "sr-only"
      }
    >
      {active && (
        <>
          <span>The free service is busy today. You can try again later, or use your own key.</span>
          <button
            type="button"
            onClick={onAddKey}
            className="ring-focus shrink-0 font-medium text-[var(--accent-text)] underline-offset-2 hover:underline"
          >
            Add your own key
          </button>
        </>
      )}
    </div>
  );
}

export function DemoBanner() {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-b border-[var(--border)] bg-[var(--accent-soft)] px-4 py-2 text-center text-[12.5px] text-[var(--text)]">
      <span>You are in the demo.</span>
      <Link href="/signup" className="font-medium text-[var(--accent-text)] underline-offset-2 hover:underline">
        Sign up to upload your own documents and search the web.
      </Link>
    </div>
  );
}
