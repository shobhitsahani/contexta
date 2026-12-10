"use client";

import * as React from "react";
import { FileText, Menu, PanelLeft } from "lucide-react";
import { useUi } from "@/components/ui-context";
import { cn } from "@/lib/utils";

interface TopBarProps {
  title: string;
  canRename: boolean;
  onRename: (title: string) => void;
  documentsCount: number;
  documentsOpen: boolean;
  onToggleDocuments: () => void;
}

export function TopBar({
  title,
  canRename,
  onRename,
  documentsCount,
  documentsOpen,
  onToggleDocuments,
}: TopBarProps) {
  const { toggleSidebar } = useUi();
  const [editing, setEditing] = React.useState(false);
  const [value, setValue] = React.useState(title);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!editing) setValue(title);
  }, [title, editing]);

  const commit = () => {
    setEditing(false);
    const next = value.trim().slice(0, 80);
    if (next && next !== title) onRename(next);
    else setValue(title);
  };

  const startEditing = () => {
    if (!canRename) return;
    setValue(title);
    setEditing(true);
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  };

  return (
    <header className="flex h-12 shrink-0 items-center gap-1.5 border-b border-[var(--border)] px-2 sm:px-3">
      <button
        id="open-chats-button"
        type="button"
        onClick={toggleSidebar}
        aria-label="Open chats"
        className="ring-focus inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--surface-2)] hover:text-[var(--text)] lg:hidden"
      >
        <Menu className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={toggleSidebar}
        aria-label="Toggle sidebar"
        className="ring-focus hidden h-9 w-9 shrink-0 items-center justify-center rounded-[8px] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--surface-2)] hover:text-[var(--text)] lg:inline-flex"
      >
        <PanelLeft className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
      </button>

      <div className="min-w-0 flex-1">
        {editing ? (
          <input
            ref={inputRef}
            value={value}
            maxLength={80}
            name="chat-title"
            aria-label="Chat title"
            onChange={(event) => setValue(event.target.value)}
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                commit();
              }
              if (event.key === "Escape") {
                event.preventDefault();
                setEditing(false);
                setValue(title);
              }
            }}
            className="w-full max-w-[420px] rounded-[8px] border border-[var(--accent)] bg-[var(--surface)] px-2 py-1 text-[14px] font-semibold text-[var(--text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          />
        ) : (
          <button
            type="button"
            onClick={startEditing}
            aria-disabled={!canRename}
            title={canRename ? "Rename chat" : undefined}
            className={cn(
              "ring-focus max-w-full truncate rounded-[6px] px-1 py-1 text-left text-[14px] font-semibold tracking-tight text-[var(--text)]",
              canRename ? "hover:text-[var(--accent-text)]" : "cursor-default",
            )}
          >
            {title || "New chat"}
          </button>
        )}
      </div>

      <button
        id="documents-toggle"
        type="button"
        onClick={onToggleDocuments}
        aria-label={`Documents, ${documentsCount} ${documentsCount === 1 ? "document" : "documents"} in this chat`}
        aria-expanded={documentsOpen}
        aria-controls="documents-panel"
        className="ring-focus inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 text-[12.5px] font-medium text-[var(--text)] transition-colors duration-150 hover:border-[var(--accent)]/50"
      >
        <FileText className="h-3.5 w-3.5 text-[var(--accent-text)]" strokeWidth={1.75} aria-hidden="true" />
        <span className="hidden sm:inline">Documents</span>
        <span
          aria-hidden="true"
          className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-[var(--surface-2)] px-1 text-[11px] tabular-nums text-[var(--text-muted)]"
        >
          {documentsCount}
        </span>
      </button>
    </header>
  );
}
