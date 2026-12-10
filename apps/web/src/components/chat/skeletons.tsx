"use client";

import { Skeleton } from "@/components/ui/skeleton";

/** Message-area skeleton while an existing chat opens. */
export function MessageSkeleton() {
  return (
    <div className="space-y-6" aria-hidden="true">
      <div className="flex justify-end">
        <Skeleton className="h-9 w-2/5 rounded-[18px]" />
      </div>
      <div className="space-y-2.5">
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-4/5" />
      </div>
      <div className="flex justify-end">
        <Skeleton className="h-9 w-1/3 rounded-[18px]" />
      </div>
      <div className="space-y-2.5">
        <Skeleton className="h-4 w-10/12" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-2/3" />
      </div>
      <span className="sr-only">Loading conversation…</span>
    </div>
  );
}

export function SidebarSkeleton() {
  return (
    <div className="space-y-1.5 px-1" role="status">
      <span className="sr-only">Loading chats</span>
      {[0, 1, 2, 3, 4].map((row) => (
        <Skeleton key={row} className="h-7 w-full rounded-[6px]" />
      ))}
    </div>
  );
}

export function DocumentsSkeleton() {
  return (
    <div className="space-y-2 p-3" role="status">
      <span className="sr-only">Loading documents</span>
      {[0, 1, 2].map((row) => (
        <div key={row} className="flex items-center gap-2.5 rounded-[8px] border border-[var(--border)] p-2.5">
          <Skeleton className="h-7 w-7 shrink-0 rounded-[6px]" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-3 w-3/4" />
            <Skeleton className="h-2.5 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}
