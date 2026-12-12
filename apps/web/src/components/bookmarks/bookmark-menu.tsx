"use client";

import * as React from "react";
import { Bookmark, BookmarkPlus, Check, Settings2 } from "lucide-react";
import type { AppBookmark } from "@/lib/types";
import { cn } from "@/lib/utils";

interface BookmarkMenuProps {
  bookmarks: AppBookmark[];
  activeIds: string[];
  onToggle: (bookmarkId: string) => void;
  onNew: () => void;
  onManage: () => void;
}

/**
 * Header bookmark control, mirroring LibreChat: the ribbon opens a menu of
 * saved bookmarks; clicking one adds or removes it from the open chat.
 */
export function BookmarkMenu({
  bookmarks,
  activeIds,
  onToggle,
  onNew,
  onManage,
}: BookmarkMenuProps) {
  const [open, setOpen] = React.useState(false);
  const wrapperRef = React.useRef<HTMLDivElement>(null);
  const buttonRef = React.useRef<HTMLButtonElement>(null);
  const hasBookmarks = activeIds.length > 0;

  React.useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={wrapperRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={
          hasBookmarks
            ? `Bookmarks (${activeIds.length} on this chat)`
            : "Bookmark chat"
        }
        aria-haspopup="menu"
        aria-expanded={open}
        title="Bookmark chat"
        className={cn(
          "ring-focus inline-flex h-8 w-8 items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--surface)] transition-colors duration-150 hover:bg-[var(--surface-2)]",
          hasBookmarks || open
            ? "text-[var(--accent-text)]"
            : "text-[var(--text-muted)] hover:text-[var(--text)]",
        )}
      >
        <Bookmark
          className="h-3.5 w-3.5"
          strokeWidth={1.75}
          fill={hasBookmarks ? "currentColor" : "none"}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Bookmarks"
          className="absolute left-0 top-[calc(100%+6px)] z-50 w-64 overflow-hidden rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-1 shadow-menu animate-fade-in"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onNew();
            }}
            className="flex w-full items-center gap-2 rounded-[7px] px-2.5 py-2 text-left text-[13px] font-medium text-[var(--text)] hover:bg-[var(--surface-2)]"
          >
            <BookmarkPlus
              className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="truncate">New bookmark</span>
          </button>

          <div className="my-1 h-px bg-[var(--border)]" />

          {bookmarks.length === 0 ? (
            <p className="px-2.5 py-2 text-[12.5px] leading-relaxed text-[var(--text-muted)]">
              No bookmarks yet. Create one to tag this chat.
            </p>
          ) : (
            <div className="max-h-64 overflow-y-auto">
              {bookmarks.map((bookmark) => {
                const selected = activeIds.includes(bookmark.id);
                return (
                  <button
                    key={bookmark.id}
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={selected}
                    onClick={() => onToggle(bookmark.id)}
                    className="flex w-full items-center gap-2 rounded-[7px] px-2.5 py-2 text-left text-[13px] text-[var(--text)] hover:bg-[var(--surface-2)]"
                  >
                    <Bookmark
                      className={cn(
                        "h-4 w-4 shrink-0",
                        selected
                          ? "text-[var(--accent-text)]"
                          : "text-[var(--text-muted)]",
                      )}
                      strokeWidth={1.75}
                      fill={selected ? "currentColor" : "none"}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {bookmark.name}
                    </span>
                    {selected ? (
                      <Check
                        className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]"
                        aria-hidden="true"
                      />
                    ) : (
                      <span className="shrink-0 text-[11.5px] tabular-nums text-[var(--text-muted)]">
                        {bookmark.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          <div className="my-1 h-px bg-[var(--border)]" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onManage();
            }}
            className="flex w-full items-center gap-2 rounded-[7px] px-2.5 py-2 text-left text-[13px] text-[var(--text)] hover:bg-[var(--surface-2)]"
          >
            <Settings2
              className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="truncate">Manage bookmarks</span>
          </button>
        </div>
      )}
    </div>
  );
}
