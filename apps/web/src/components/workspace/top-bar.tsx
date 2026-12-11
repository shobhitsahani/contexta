"use client";

import * as React from "react";
import { type LlmKey } from "@contexta/shared";
import {
  Bookmark,
  FileText,
  Menu,
  PlusCircle,
  SlidersHorizontal,
} from "lucide-react";
import { useUi } from "@/components/ui-context";
import { ModelSelector } from "@/components/workspace/model-selector";
import { type ModelProviderEntry } from "@/components/workspace/model-catalog";
import { cn } from "@/lib/utils";

interface TopBarProps {
  title: string;
  canRename: boolean;
  onRename: (title: string) => void;
  documentsCount: number;
  documentsOpen: boolean;
  onToggleDocuments: () => void;
  modelLabel?: string;
  providerId?: string;
  savedKeys?: LlmKey[];
  modelSuggestions?: Record<string, string[]>;
  onSelectModel?: (provider: ModelProviderEntry, model: string) => void;
  onKeysChanged?: () => void;
  isPinned?: boolean;
  onTogglePin?: () => void;
}

export function TopBar({
  title,
  canRename,
  onRename,
  documentsCount,
  documentsOpen,
  onToggleDocuments,
  modelLabel = "gemini-2.5-flash",
  providerId = "google",
  savedKeys = [],
  modelSuggestions,
  onSelectModel,
  onKeysChanged,
  isPinned = false,
  onTogglePin,
}: TopBarProps) {
  const { toggleSidebar, setApiKeyOpen, newChat } = useUi();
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
    <header className="flex h-13 min-h-[52px] shrink-0 items-center justify-between gap-2 border-b border-[var(--border)]/70 px-3 sm:px-4">
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <button
          id="open-chats-button"
          type="button"
          onClick={toggleSidebar}
          aria-label="Open chats"
          className="ring-focus inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--surface-2)] hover:text-[var(--text)] lg:hidden"
        >
          <Menu className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
        </button>

        {/* LibreChat-style dual-panel model & provider selector */}
        <ModelSelector
          selectedProviderId={providerId}
          selectedModel={modelLabel}
          savedKeys={savedKeys}
          suggestions={modelSuggestions}
          onSelectModel={(provider, model) => onSelectModel?.(provider, model)}
          onKeysChanged={onKeysChanged}
        />

        {/* Quick header action buttons beside model pill (LibreChat header bar) */}
        <div className="hidden sm:flex items-center gap-1">
          {canRename && onTogglePin && (
            <button
              type="button"
              onClick={onTogglePin}
              aria-label={isPinned ? "Unpin chat" : "Pin chat"}
              title={isPinned ? "Unpin chat" : "Bookmark / Pin chat"}
              className={cn(
                "ring-focus inline-flex h-8 w-8 items-center justify-center rounded-[9px] border border-[var(--border)] bg-[var(--surface)] transition-colors duration-150 hover:bg-[var(--surface-2)]",
                isPinned ? "text-[var(--accent-text)]" : "text-[var(--text-muted)] hover:text-[var(--text)]",
              )}
            >
              <Bookmark
                className={cn("h-3.5 w-3.5", isPinned && "fill-current")}
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </button>
          )}
          <button
            type="button"
            onClick={newChat}
            aria-label="Start new chat"
            title="New chat"
            className="ring-focus inline-flex h-8 w-8 items-center justify-center rounded-[9px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
          >
            <PlusCircle className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="min-w-0 flex-1 pl-1">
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
              className="w-full max-w-[360px] rounded-[8px] border border-[var(--accent)] bg-[var(--surface)] px-2 py-1 text-[13.5px] font-medium text-[var(--text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            />
          ) : (
            <button
              type="button"
              onClick={startEditing}
              aria-disabled={!canRename}
              title={canRename ? "Rename chat" : undefined}
              className={cn(
                "ring-focus max-w-full truncate rounded-[6px] px-1.5 py-1 text-left text-[13.5px] font-medium tracking-tight text-[var(--text-muted)] transition-colors",
                canRename ? "hover:text-[var(--text)]" : "cursor-default",
              )}
            >
              {title || "New chat"}
            </button>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          id="documents-toggle"
          type="button"
          onClick={onToggleDocuments}
          aria-label={`Documents, ${documentsCount} ${documentsCount === 1 ? "document" : "documents"} in this chat`}
          aria-expanded={documentsOpen}
          aria-controls="documents-panel"
          className="ring-focus inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] font-medium text-[var(--text)] transition-colors duration-150 hover:border-[var(--accent)]/50 hover:bg-[var(--surface-2)]"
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

        <button
          type="button"
          onClick={() => setApiKeyOpen(true)}
          aria-label="API and model parameters"
          title="API & model settings"
          className="ring-focus inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
