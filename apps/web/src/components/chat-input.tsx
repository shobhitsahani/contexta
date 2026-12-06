"use client";

import * as React from "react";
import { ArrowUp, Square, Paperclip } from "lucide-react";
import { cn } from "@/lib/utils";

interface ChatInputProps {
  onSend: (content: string) => void;
  onStop?: () => void;
  streaming?: boolean;
  disabled?: boolean;
  placeholder?: string;
  suggestions?: string[];
  onAttachClick?: () => void;
  attachLabel?: string;
  className?: string;
}

export function ChatInput({
  onSend,
  onStop,
  streaming = false,
  disabled = false,
  placeholder,
  suggestions = [],
  onAttachClick,
  attachLabel = "Attach or replace file",
  className,
}: ChatInputProps) {
  const [value, setValue] = React.useState("");
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed || disabled || streaming) return;
    onSend(trimmed);
    setValue("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setValue(e.target.value);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 150)}px`;
    }
  };

  return (
    <div className={cn("sticky bottom-0 z-20 px-4 pb-4 pt-2 sm:px-6", className)}>
      <div className="mx-auto max-w-[720px] space-y-2.5">
        {/* Suggested follow-up chips */}
        {suggestions.length > 0 && !streaming && !disabled && (
          <div className="flex flex-wrap items-center gap-1.5">
            {suggestions.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onSend(q)}
                className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[13px] text-[var(--text-secondary)] hover:border-[var(--accent)]/40 hover:text-[var(--text-primary)] transition-colors duration-200 ease-apple active:scale-[0.98]"
              >
                {q}
              </button>
            ))}
          </div>
        )}

        {/* Glassmorphic Pill Input */}
        <form
          onSubmit={handleSubmit}
          className="glass flex items-end gap-2 rounded-[26px] border border-[var(--border)] p-1.5 pl-3 shadow-apple transition-[border-color,box-shadow] duration-200 ease-apple focus-within:border-[var(--accent)] focus-within:ring-[3.5px] focus-within:ring-[var(--accent-ring)]"
        >
          {onAttachClick && (
            <button
              type="button"
              onClick={onAttachClick}
              aria-label={attachLabel}
              title={attachLabel}
              className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              <Paperclip className="h-[18px] w-[18px]" strokeWidth={1.5} />
            </button>
          )}

          <textarea
            ref={textareaRef}
            id="message-input"
            aria-label="Message input"
            rows={1}
            placeholder={
              placeholder ??
              (disabled
                ? "Add an API key in Settings to continue..."
                : "Ask a question about your document...")
            }
            value={value}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            disabled={disabled && !streaming}
            className="max-h-[150px] min-h-[40px] flex-1 resize-none bg-transparent py-2 text-[15px] leading-[1.45] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus-visible:shadow-none"
          />

          {streaming ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop generating"
              title="Stop generating"
              className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--text-primary)] text-[var(--bg)] hover:opacity-85 transition-[transform,opacity] duration-200 ease-apple active:scale-[0.95]"
            >
              <Square className="h-3.5 w-3.5 fill-current" strokeWidth={1.5} />
            </button>
          ) : (
            <button
              type="submit"
              disabled={disabled || !value.trim()}
              aria-label="Send message"
              title="Send message"
              className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] active:bg-[var(--accent-active)] disabled:bg-[var(--bg-secondary)] disabled:text-[var(--text-tertiary)] transition-[transform,background-color] duration-200 ease-apple active:scale-[0.95]"
            >
              <ArrowUp className="h-[18px] w-[18px]" strokeWidth={2} />
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
