"use client";

import * as React from "react";
import { type Message, type Source } from "@contexta/shared";
import { MessageBubble } from "@/components/message-bubble";
import { ArrowDown, MessageSquare } from "lucide-react";

interface MessageListProps {
  messages: Message[];
  streamingMessageId: string | null;
  onToggleSource: (source: Source) => void;
  /** Phase 7: renders "Search the web" for not-in-document answers. */
  onWebSearch?: (message: Message) => void;
  webSearchingId?: string | null;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
}

export function MessageList({
  messages,
  streamingMessageId,
  onToggleSource,
  onWebSearch,
  webSearchingId,
  scrollContainerRef,
}: MessageListProps) {
  const bottomRef = React.useRef<HTMLDivElement>(null);
  const [userScrolledUp, setUserScrolledUp] = React.useState(false);

  // Track scroll position on the parent scroll container
  React.useEffect(() => {
    const el = scrollContainerRef?.current;
    if (!el) return;

    const handleScroll = () => {
      const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      setUserScrolledUp(distanceFromBottom > 120);
    };

    el.addEventListener("scroll", handleScroll, { passive: true });
    return () => el.removeEventListener("scroll", handleScroll);
  }, [scrollContainerRef]);

  // Smart auto-scroll: only scroll if user hasn't scrolled up
  React.useEffect(() => {
    if (!userScrolledUp) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [messages, streamingMessageId, userScrolledUp]);

  const jumpToLatest = () => {
    setUserScrolledUp(false);
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  };

  return (
    <div
      className="relative flex flex-col gap-y-5"
      aria-live="polite"
      aria-relevant="additions text"
    >
      {messages.length === 0 && (
        <div className="flex flex-col items-center justify-center py-12 text-center animate-fade-in">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--bg-secondary)] text-[var(--text-secondary)]">
            <MessageSquare className="h-5 w-5" strokeWidth={1.5} />
          </div>
          <p className="text-[15px] font-medium text-[var(--text-primary)]">
            Ask anything about your document
          </p>
          <p className="mt-1 max-w-sm text-[13px] text-[var(--text-secondary)]">
            Answers are grounded in your uploaded file with clickable page citations.
          </p>
        </div>
      )}

      {messages.map((message) => {
        // Once a web answer exists for a not-in-document message, hide the
        // offer so the same question cannot be charged twice.
        const alreadySearched = messages.some(
          (m) => m.parentMessageId === message.id && m.kind === "web_answer",
        );
        return (
          <MessageBubble
            key={message.id}
            message={message}
            streaming={streamingMessageId === message.id && message.role === "assistant"}
            onToggleSource={onToggleSource}
            onWebSearch={alreadySearched ? undefined : onWebSearch}
            webSearching={webSearchingId === message.id}
          />
        );
      })}

      <div ref={bottomRef} className="h-px" />

      {userScrolledUp && messages.length > 0 && (
        <div className="sticky bottom-4 z-20 flex justify-center pointer-events-none">
          <button
            type="button"
            onClick={jumpToLatest}
            aria-label="Jump to latest message"
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] glass px-3.5 py-1.5 text-[13px] font-medium text-[var(--text-primary)] shadow-apple hover:bg-[var(--bg-secondary)] transition-[transform,background-color] duration-200 ease-apple active:scale-[0.98] animate-fade-up"
          >
            <ArrowDown className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.5} />
            <span>Jump to latest</span>
          </button>
        </div>
      )}
    </div>
  );
}
