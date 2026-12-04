"use client";

import * as React from "react";
import { type Message, type Source } from "@contexta/shared";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { Copy, Check, FileText } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface MessageBubbleProps {
  message: Message;
  streaming: boolean;
  onToggleSource: (source: Source) => void;
}

export function MessageBubble({
  message,
  streaming,
  onToggleSource,
}: MessageBubbleProps) {
  const isAssistant = message.role === "assistant";
  const sources = message.sources ?? [];
  const [copied, setCopied] = React.useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      toast.success("Response copied");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Failed to copy message");
    }
  };

  const handleCitationClick = (n: number) => {
    const src = sources.find((s) => s.n === n);
    if (src) {
      onToggleSource(src);
    } else {
      onToggleSource({
        n,
        documentId: "doc-1",
        fileName: "Indexed Document",
        page: 1,
        snippet: `Passage corresponding to citation [${n}].`,
      });
    }
  };

  return (
    <article
      aria-label={isAssistant ? "Assistant message" : "Your message"}
      className={cn(
        "group flex w-full flex-col gap-1.5 animate-fade-up",
        isAssistant ? "items-start" : "items-end",
      )}
    >
      {/* Bubble */}
      <div
        className={cn(
          "relative max-w-[85%] sm:max-w-[75%] rounded-[20px] px-4 py-3 text-[15px] leading-[1.5]",
          isAssistant
            ? "bg-[var(--bg-secondary)] text-[var(--text-primary)] rounded-tl-[6px]"
            : "bg-[var(--accent)] text-white rounded-tr-[6px]",
        )}
      >
        {message.content ? (
          <div className="inline">
            <MarkdownRenderer
              content={message.content}
              sources={sources}
              onCitationClick={handleCitationClick}
              isUser={!isAssistant}
            />
            {streaming && (
              <span
                aria-hidden="true"
                className="ml-0.5 inline-block h-[15px] w-[2px] align-middle bg-[var(--accent)] animate-cursor-blink"
              />
            )}
          </div>
        ) : (
          streaming && (
            <div className="flex items-center gap-1.5 py-1 text-[13px] text-[var(--text-secondary)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--text-tertiary)] animate-pulse" />
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--text-tertiary)] animate-pulse [animation-delay:150ms]" />
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--text-tertiary)] animate-pulse [animation-delay:300ms]" />
            </div>
          )
        )}
      </div>

      {/* Sources pills below assistant bubble */}
      {isAssistant && sources.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 px-1 pt-0.5">
          {sources.map((s) => (
            <button
              key={`cite-${message.id}-${s.n}`}
              type="button"
              onClick={() => onToggleSource(s)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[12px] font-medium text-[var(--text-secondary)] hover:border-[var(--accent)]/40 hover:text-[var(--accent)] transition-colors"
            >
              <FileText className="h-3 w-3 text-[var(--accent)]" strokeWidth={1.5} />
              <span className="font-mono font-semibold text-[var(--accent)]">[{s.n}]</span>
              <span className="max-w-[130px] truncate">{s.fileName}</span>
              {s.page != null && (
                <span className="text-[var(--text-tertiary)]">p.{s.page}</span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* Subtle footer row: timestamp + copy */}
      <div className="flex items-center gap-2 px-1 text-[12px] text-[var(--text-tertiary)]">
        <span>
          {new Date(message.createdAt).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </span>
        {isAssistant && !streaming && message.content && (
          <button
            type="button"
            onClick={handleCopy}
            aria-label="Copy assistant response"
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] text-[var(--text-secondary)] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-[var(--bg-secondary)] transition-opacity"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-[var(--success)]" strokeWidth={1.5} />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" strokeWidth={1.5} />
                <span>Copy</span>
              </>
            )}
          </button>
        )}
      </div>
    </article>
  );
}

export type { Source };
