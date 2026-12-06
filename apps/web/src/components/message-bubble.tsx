"use client";

import * as React from "react";
import { type Message, type Source } from "@contexta/shared";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { Copy, Check, FileText, Globe, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface MessageBubbleProps {
  message: Message;
  streaming: boolean;
  onToggleSource: (source: Source) => void;
  /** Phase 7: offered only for a finished not-in-document answer. */
  onWebSearch?: (message: Message) => void;
  webSearching?: boolean;
}

export function MessageBubble({
  message,
  streaming,
  onToggleSource,
  onWebSearch,
  webSearching = false,
}: MessageBubbleProps) {
  const isAssistant = message.role === "assistant";
  const sources = message.sources ?? [];
  const webSources = message.webSources ?? [];
  const [copied, setCopied] = React.useState(false);

  if (isAssistant && !message.content && !streaming) {
    return null;
  }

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
            ? message.kind === "web_answer"
              ? "border border-dashed border-[var(--accent)]/45 bg-[var(--accent-tint)] text-[var(--text-primary)] rounded-tl-[6px]"
              : "bg-[var(--bg-secondary)] text-[var(--text-primary)] rounded-tl-[6px]"
            : "bg-[var(--accent)] text-white rounded-tr-[6px]",
        )}
      >
        {isAssistant && message.kind === "web_answer" && (
          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
            <Globe className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
            <span>From the web, not from your document</span>
          </div>
        )}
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

        {isAssistant && message.kind === "web_answer" && webSources.length > 0 && (
          <div className="mt-2.5 flex flex-col gap-1 border-t border-[var(--accent)]/20 pt-2">
            {webSources.map((w) => (
              <a
                key={`web-in-${message.id}-${w.url}`}
                href={w.url}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--accent)] underline-offset-2 hover:underline"
              >
                <ExternalLink className="h-3 w-3 shrink-0" strokeWidth={1.5} aria-hidden />
                <span className="truncate">{w.title}</span>
              </a>
            ))}
          </div>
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

      {/* Phase 7: web sources for an answer that used web search */}
      {isAssistant && webSources.length > 0 && message.kind !== "web_answer" && (
        <div className="flex flex-wrap items-center gap-1.5 px-1 pt-0.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
            <Globe className="h-3 w-3" strokeWidth={1.5} />
            Web
          </span>
          {webSources.map((w) => (
            <a
              key={`web-${message.id}-${w.url}`}
              href={w.url}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[12px] font-medium text-[var(--text-secondary)] hover:border-[var(--accent)]/40 hover:text-[var(--accent)] transition-colors"
            >
              <ExternalLink className="h-3 w-3 text-[var(--accent)]" strokeWidth={1.5} />
              <span className="max-w-[180px] truncate">{w.title}</span>
            </a>
          ))}
        </div>
      )}

      {/* Phase 7: user-initiated web search, never automatic */}
      {isAssistant && !streaming && message.kind === "not_in_doc" && onWebSearch && (
        <div className="px-1 pt-0.5">
          <button
            type="button"
            onClick={() => onWebSearch(message)}
            disabled={webSearching}
            className="inline-flex items-center gap-2 rounded-full border border-[var(--accent)]/30 bg-[var(--accent-tint)] px-3 py-1.5 text-[12px] font-medium text-[var(--accent)] transition-colors hover:border-[var(--accent)]/60 disabled:cursor-wait disabled:opacity-70"
          >
            <Globe
              className={cn("h-3.5 w-3.5", webSearching && "animate-spin")}
              strokeWidth={1.5}
            />
            <span>{webSearching ? "Searching the web..." : "Search the web"}</span>
            <span className="font-normal text-[var(--text-secondary)]">
              uses 1 question
            </span>
          </button>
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
