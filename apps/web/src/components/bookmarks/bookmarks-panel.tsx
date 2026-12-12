"use client";

import * as React from "react";
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useApp } from "@/context/app-context";
import type { AppBookmark } from "@/lib/types";
import { BookmarkDialog } from "./bookmark-dialog";

interface BookmarksPanelProps {
  onFilter: (bookmarkId: string) => void;
  onNavigate?: () => void;
}

export function BookmarksPanel({ onFilter, onNavigate }: BookmarksPanelProps) {
  const {
    bookmarks,
    bookmarksLoading,
    createBookmark,
    updateBookmark,
    deleteBookmark,
    moveBookmark,
  } = useApp();
  const [query, setQuery] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<AppBookmark | null>(null);
  const [deleting, setDeleting] = React.useState<AppBookmark | null>(null);

  const needle = query.trim().toLowerCase();
  const filtered = needle
    ? bookmarks.filter(
        (bookmark) =>
          bookmark.name.toLowerCase().includes(needle) ||
          bookmark.description.toLowerCase().includes(needle),
      )
    : bookmarks;

  const remove = async () => {
    if (!deleting) return;
    try {
      await deleteBookmark(deleting.id);
      toast.success("Bookmark deleted");
    } catch {
      toast.error("Could not delete the bookmark.");
    } finally {
      setDeleting(null);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col px-3 py-3">
      <div className="flex items-center justify-between pb-2.5">
        <h2 className="text-[15px] font-semibold text-[var(--text)]">
          Bookmarks
        </h2>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          aria-label="New bookmark"
          title="New bookmark"
          className="ring-focus inline-flex h-7 w-7 items-center justify-center rounded-[7px] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="relative mb-3">
        <Search
          className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
          aria-hidden="true"
        />
        <input
          type="text"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search bookmarks"
          aria-label="Search bookmarks"
          className="ring-focus h-8 w-full rounded-[8px] border border-[var(--border)] bg-[var(--bg)] pl-8 pr-3 text-[13px] text-[var(--text)] placeholder:text-[var(--text-muted)]"
        />
      </div>

      {bookmarksLoading && bookmarks.length === 0 ? (
        <div className="space-y-1.5" role="status" aria-label="Loading bookmarks">
          {[0, 1, 2].map((row) => (
            <div
              key={row}
              className="h-12 animate-pulse rounded-[8px] bg-[var(--surface-2)]"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center px-3 py-8 text-center">
          <Bookmark
            className="mb-2.5 h-6 w-6 text-[var(--text-muted)]"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <p className="text-[13.5px] font-semibold text-[var(--text)]">
            {bookmarks.length === 0 ? "No bookmarks yet" : "No matching bookmarks"}
          </p>
          <p className="mt-1 max-w-[220px] text-[12px] leading-relaxed text-[var(--text-muted)]">
            {bookmarks.length === 0
              ? "Save a chat with the bookmark button in its header, or create one here."
              : "Try another name or description."}
          </p>
          {bookmarks.length === 0 && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="ring-focus mt-4 inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-2)]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New bookmark</span>
            </button>
          )}
        </div>
      ) : (
        <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto">
          {filtered.map((bookmark) => {
            const index = bookmarks.findIndex((row) => row.id === bookmark.id);
            const canMoveUp = index > 0;
            const canMoveDown = index >= 0 && index < bookmarks.length - 1;
            return (
              <li key={bookmark.id} className="group relative">
                <button
                  type="button"
                  onClick={() => {
                    onFilter(bookmark.id);
                    onNavigate?.();
                  }}
                  aria-label={`Show chats in ${bookmark.name}`}
                  className="ring-focus flex w-full items-start gap-2 rounded-[8px] py-2 pl-2.5 pr-20 text-left transition-colors hover:bg-[var(--surface-2)]"
                >
                  <Bookmark
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-[var(--text)]">
                      {bookmark.name}
                    </span>
                    {bookmark.description && (
                      <span className="mt-0.5 block truncate text-[11.5px] text-[var(--text-muted)]">
                        {bookmark.description}
                      </span>
                    )}
                    <span className="mt-0.5 block text-[11px] tabular-nums text-[var(--text-muted)]">
                      {bookmark.count} {bookmark.count === 1 ? "chat" : "chats"}
                    </span>
                  </span>
                </button>

                <div className="absolute right-1 top-1.5 flex items-center gap-0.5 opacity-100 lg:opacity-0 lg:transition-opacity lg:duration-150 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100">
                  <button
                    type="button"
                    onClick={() => moveBookmark(bookmark.id, -1)}
                    disabled={!canMoveUp}
                    aria-label={`Move ${bookmark.name} up`}
                    title="Move up"
                    className="ring-focus inline-flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)] disabled:pointer-events-none disabled:opacity-30"
                  >
                    <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveBookmark(bookmark.id, 1)}
                    disabled={!canMoveDown}
                    aria-label={`Move ${bookmark.name} down`}
                    title="Move down"
                    className="ring-focus inline-flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)] disabled:pointer-events-none disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(bookmark)}
                    aria-label={`Edit ${bookmark.name}`}
                    title="Edit bookmark"
                    className="ring-focus inline-flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleting(bookmark)}
                    aria-label={`Delete ${bookmark.name}`}
                    title="Delete bookmark"
                    className="ring-focus inline-flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger-text)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <BookmarkDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        canAttach={false}
        onSubmit={async (values) => {
          await createBookmark({ name: values.name, description: values.description });
          toast.success(`Bookmark "${values.name}" created.`);
        }}
      />

      <BookmarkDialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        bookmark={editing}
        onSubmit={async (values) => {
          if (!editing) return;
          await updateBookmark(editing.id, {
            name: values.name,
            description: values.description,
          });
          toast.success("Bookmark updated");
        }}
      />

      <Dialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete bookmark?</DialogTitle>
            <DialogDescription>
              “{deleting?.name}” will be removed from every chat. The chats
              themselves stay.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => void remove()}>
              Delete bookmark
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
