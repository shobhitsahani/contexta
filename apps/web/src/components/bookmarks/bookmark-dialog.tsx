"use client";

import * as React from "react";
import { LIMITS } from "@contexta/shared";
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
import { Input } from "@/components/ui/input";
import type { AppBookmark } from "@/lib/types";

export interface BookmarkDialogValues {
  name: string;
  description: string;
  addToChat: boolean;
}

interface BookmarkDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pass a bookmark to edit it; omit to create a new one. */
  bookmark?: AppBookmark | null;
  /** Show the "Add to this chat" checkbox (creating from an open chat). */
  canAttach?: boolean;
  attachDefault?: boolean;
  onSubmit: (values: BookmarkDialogValues) => Promise<void>;
}

export function BookmarkDialog({
  open,
  onOpenChange,
  bookmark = null,
  canAttach = false,
  attachDefault = true,
  onSubmit,
}: BookmarkDialogProps) {
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [addToChat, setAddToChat] = React.useState(attachDefault);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const isEdit = Boolean(bookmark);

  React.useEffect(() => {
    if (!open) return;
    setName(bookmark?.name ?? "");
    setDescription(bookmark?.description ?? "");
    setAddToChat(attachDefault);
    setError(null);
    setPending(false);
  }, [open, bookmark, attachDefault]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (pending) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Give the bookmark a name.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      await onSubmit({
        name: trimmed,
        description: description.trim(),
        addToChat: canAttach ? addToChat : false,
      });
      onOpenChange(false);
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Could not save the bookmark.";
      setError(message);
      toast.error(message);
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md rounded-[14px]">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit bookmark" : "New bookmark"}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Rename it, change the note, or move it in the list."
              : "Bookmarks are named tags you can attach to any chat."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="bookmark-name"
              className="block text-[13px] font-medium text-[var(--text)]"
            >
              Name
            </label>
            <Input
              id="bookmark-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. Research"
              autoFocus
              maxLength={LIMITS.BOOKMARK_NAME_MAX}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "bookmark-name-error" : undefined}
            />
            {error && (
              <p
                id="bookmark-name-error"
                role="alert"
                className="text-[12.5px] text-[var(--danger-text)]"
              >
                {error}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="bookmark-description"
              className="block text-[13px] font-medium text-[var(--text)]"
            >
              Description (optional)
            </label>
            <textarea
              id="bookmark-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="What belongs in this bookmark?"
              maxLength={LIMITS.BOOKMARK_DESCRIPTION_MAX}
              rows={3}
              className="flex min-h-[84px] w-full resize-none rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-[14px] leading-relaxed text-[var(--text)] placeholder:text-[var(--text-muted)] transition-[border-color,box-shadow] duration-150 ease-smooth focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            />
          </div>

          {canAttach && !isEdit && (
            <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[var(--text)]">
              <input
                type="checkbox"
                checked={addToChat}
                onChange={(event) => setAddToChat(event.target.checked)}
                className="h-4 w-4 rounded border-[var(--border)] accent-[var(--accent-strong)]"
              />
              Add to this chat
            </label>
          )}

          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={pending || !name.trim()}>
              {pending ? "Saving…" : isEdit ? "Save changes" : "Create bookmark"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
