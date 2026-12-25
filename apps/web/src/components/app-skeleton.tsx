"use client";

interface AppSkeletonProps {
  slow?: boolean;
}

/**
 * Static loading shell rendered while `/api/me` is pending.
 * Matches the real app frame (collapsed icon rail on desktop, hidden on mobile,
 * 52px header, centered chat column, and composer box) so nothing shifts when
 * the workspace mounts. Contains no user data and no focusable elements.
 */
export function AppSkeleton({ slow = false }: AppSkeletonProps) {
  return (
    <div
      role="status"
      aria-busy="true"
      className="flex h-dvh w-full overflow-hidden bg-[var(--bg)] text-[var(--text)]"
    >
      <span className="sr-only">Loading</span>

      {/* Desktop collapsed icon rail (matches IconRail in sidebar.tsx) */}
      <div
        aria-hidden="true"
        className="hidden h-dvh w-[52px] shrink-0 flex-col items-center justify-between border-r border-[var(--border)]/50 bg-[var(--sidebar)] py-2.5 lg:flex"
      >
        <div className="flex w-full flex-col items-center">
          <div className="mb-2 flex w-full justify-center border-b border-[var(--border)] pb-2.5">
            <div className="h-9 w-9 rounded-[10px] bg-[var(--surface-2)] motion-safe:animate-pulse" />
          </div>
          <div className="flex flex-col items-center gap-1.5">
            {[0, 1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="h-9 w-9 rounded-[10px] bg-[var(--surface-2)] motion-safe:animate-pulse"
              />
            ))}
          </div>
        </div>
        <div className="h-9 w-9 rounded-[10px] bg-[var(--surface-2)] motion-safe:animate-pulse" />
      </div>

      {/* Main workspace column */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Header (matches TopBar in workspace/top-bar.tsx) */}
        <div
          aria-hidden="true"
          className="flex h-13 min-h-[52px] shrink-0 items-center justify-between gap-2 px-3 sm:px-4"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <div className="h-8 w-8 shrink-0 rounded-[8px] bg-[var(--surface-2)] motion-safe:animate-pulse lg:hidden" />
            <div className="h-8 w-36 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] motion-safe:animate-pulse sm:w-44" />
            <div className="h-8 w-8 rounded-full border border-[var(--border)] bg-[var(--surface)] motion-safe:animate-pulse" />
          </div>
          <div className="h-8 w-14 shrink-0 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] motion-safe:animate-pulse sm:w-28" />
        </div>

        {/* Chat area (matches Workspace scroll container) */}
        <div className="relative min-h-0 flex-1 overflow-hidden">
          <div
            aria-hidden="true"
            className="mx-auto flex h-full w-full max-w-message flex-col justify-center gap-7 px-4 py-6 sm:px-0"
          >
            <div className="flex justify-end">
              <div className="h-10 w-2/5 rounded-[18px] bg-[var(--user-bubble)] motion-safe:animate-pulse" />
            </div>
            <div className="space-y-2.5">
              <div className="h-4 w-11/12 rounded-[6px] bg-[var(--surface-2)] motion-safe:animate-pulse" />
              <div className="h-4 w-full rounded-[6px] bg-[var(--surface-2)] motion-safe:animate-pulse" />
              <div className="h-4 w-3/4 rounded-[6px] bg-[var(--surface-2)] motion-safe:animate-pulse" />
            </div>
            <div className="flex justify-end">
              <div className="h-10 w-1/3 rounded-[18px] bg-[var(--user-bubble)] motion-safe:animate-pulse" />
            </div>
            <div className="space-y-2.5">
              <div className="h-4 w-10/12 rounded-[6px] bg-[var(--surface-2)] motion-safe:animate-pulse" />
              <div className="h-4 w-2/3 rounded-[6px] bg-[var(--surface-2)] motion-safe:animate-pulse" />
            </div>
          </div>

          {slow && (
            <div className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center px-4">
              <p className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-center text-[13px] text-[var(--text-muted)]">
                Waking up the server, this can take a minute.
              </p>
            </div>
          )}
        </div>

        {/* Input box (matches Composer footer in workspace.tsx) */}
        <div aria-hidden="true" className="shrink-0 pb-[max(10px,env(safe-area-inset-bottom))]">
          <div className="mx-auto w-full max-w-message px-4 sm:px-0">
            <div className="rounded-[26px] border border-[var(--border)] bg-[var(--surface)] p-3.5">
              <div className="h-9 w-2/5 rounded-[8px] bg-[var(--surface-2)] motion-safe:animate-pulse" />
              <div className="mt-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-full bg-[var(--surface-2)] motion-safe:animate-pulse" />
                  <div className="h-8 w-20 rounded-full bg-[var(--surface-2)] motion-safe:animate-pulse" />
                </div>
                <div className="h-8 w-8 rounded-full bg-[var(--surface-2)] motion-safe:animate-pulse" />
              </div>
            </div>
          </div>
          <div className="mx-auto mt-2 h-3.5 w-48 rounded bg-[var(--surface-2)]/60 motion-safe:animate-pulse" />
        </div>
      </div>
    </div>
  );
}
