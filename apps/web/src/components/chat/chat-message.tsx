"use client";

import * as React from "react";
import { type Message } from "@contexta/shared";
import { Check, Copy, Globe, RotateCcw, Sparkles } from "lucide-react";
import {
  CitationPopoverProvider,
  FindingSources,
  SourcesFooter,
  type CitationHandlers,
  type CitationOrigin,
} from "@/components/chat/citations";
import { Markdown } from "@/components/chat/markdown";
import { WebAnswerCard } from "@/components/chat/web-answer-card";
import { type CitationSource, docCitations } from "@/lib/citations";
import { answerTag, answerText, isWebAnswer } from "@/lib/message-content";
import { useCopy } from "@/lib/hooks";
import { cn } from "@/lib/utils";

interface ChatMessageProps {
  message: Message;
  streaming: boolean;
  webSearching: boolean;
  webAnswered: boolean;
  failed?: boolean;
  keyRequired?: boolean;
  onAddKey?: () => void;
  onSearchWeb?: (message: Message) => void;
  onRetry?: (message: Message) => void;
  /** Open the cited passage in the document drawer (doc answers). */
  onJumpToSource?: (source: CitationSource) => void;
}

export function KeyRequiredCard({
  promptText = "Add your own API key to send messages.",
  onAddKey,
}: {
  promptText?: string;
  onAddKey?: () => void;
}) {
  return (
    <div
      role="alert"
      className="mt-1 max-w-[380px] rounded-xl border border-red-300 bg-red-50 px-4 py-3.5 text-red-950 dark:border-[#dc2626]/45 dark:bg-[rgba(127,29,29,0.28)] dark:text-red-50"
    >
      <p className="text-[13.5px] leading-snug">{promptText}</p>
      {onAddKey && (
        <button
          type="button"
          onClick={onAddKey}
          className="ring-focus mt-3 inline-flex h-8 items-center justify-center rounded-lg bg-neutral-950 px-3.5 text-[12.5px] font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-neutral-800 enabled:active:scale-[0.97] dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"
        >
          Add your key
        </button>
      )}
    </div>
  );
}

function TypingDots() {
  return (
    <span className="typing-dots" role="status">
      <span className="sr-only">Contexta is thinking</span>
      <span aria-hidden="true" />
      <span aria-hidden="true" />
      <span aria-hidden="true" />
    </span>
  );
}

export function ChatMessage({
  message,
  streaming,
  webSearching,
  webAnswered,
  failed,
  keyRequired = false,
  onAddKey,
  onSearchWeb,
  onRetry,
  onJumpToSource,
}: ChatMessageProps) {
  const { copied, copy } = useCopy();
  const text = React.useMemo(() => answerText(message.content), [message.content]);
  const tag = answerTag(message);
  const citations = React.useMemo(() => docCitations(message.sources), [message.sources]);
  const [citationFocus, setCitationFocus] = React.useState<{
    n: number | null;
    origin: CitationOrigin | null;
  }>({ n: null, origin: null });
  const handleActivateCitation = React.useCallback(
    (n: number | null, origin?: CitationOrigin) => {
      setCitationFocus({ n, origin: n === null ? null : (origin ?? "chip") });
    },
    [],
  );
  const citationHandlers: CitationHandlers = {
    activeN: citationFocus.n,
    activeOrigin: citationFocus.origin,
    onActivate: handleActivateCitation,
    onJump: onJumpToSource,
    streaming,
  };

  if (message.role === "user") {
    return (
      <div className="group/user flex flex-col items-end gap-0.5">
        <div className="max-w-[80%] whitespace-pre-wrap break-words rounded-[18px] bg-[var(--user-bubble)] px-4 py-2.5 text-[15px] leading-relaxed text-[var(--text)]">
          {message.content}
        </div>
        <button
          type="button"
          onClick={() => void copy(message.content)}
          aria-label={copied ? "Message copied" : "Copy message"}
          title={copied ? "Copied" : "Copy"}
          className={cn(
            "ring-focus inline-flex h-6 w-6 items-center justify-center rounded-[5px] text-[var(--text-muted)] transition-[opacity,background-color,color,transform] duration-150 hover:bg-[var(--surface-2)] hover:text-[var(--text)] active:scale-[0.95] sm:opacity-0 sm:group-hover/user:opacity-100 sm:focus-visible:opacity-100",
            copied ? "opacity-100 sm:opacity-100" : "opacity-60",
          )}
        >
          <span className="grid place-items-center">
            <span
              aria-hidden="true"
              className={cn(
                "[grid-area:1/1] transition-[opacity,filter,transform] duration-300 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:scale-100 motion-reduce:blur-[0px]",
                copied
                  ? "scale-100 opacity-100 blur-[0px]"
                  : "scale-[0.25] opacity-0 blur-[4px]",
              )}
            >
              <Check className="h-3 w-3 text-[var(--success)]" aria-hidden="true" />
            </span>
            <span
              aria-hidden="true"
              className={cn(
                "[grid-area:1/1] transition-[opacity,filter,transform] duration-300 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:scale-100 motion-reduce:blur-[0px]",
                copied
                  ? "scale-[0.25] opacity-0 blur-[4px]"
                  : "scale-100 opacity-100 blur-[0px]",
              )}
            >
              <Copy className="h-3 w-3" aria-hidden="true" />
            </span>
          </span>
        </button>
      </div>
    );
  }

  if (isWebAnswer(message)) {
    return (
      <WebAnswerCard
        id={message.id}
        content={message.content}
        sources={message.webSources ?? []}
        loading={streaming}
      />
    );
  }

  const notInDocument = tag === "NOT_IN_DOC" || tag === "PARTIAL";
  const showSearch = notInDocument && Boolean(onSearchWeb) && !webAnswered;

  const copyButton = !streaming ? (
    <div className="flex shrink-0 items-center gap-1 transition-opacity duration-150">
      <button
        type="button"
        onClick={() => void copy(text)}
        aria-label={copied ? "Answer copied" : "Copy answer"}
        title={copied ? "Copied" : "Copy"}
        className="ring-focus inline-flex h-7 items-center gap-1.5 rounded-[6px] px-1.5 text-[12px] text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
      >
        {/* Copy -> Copied cross-fade: scale 0.25, blur 4px, opacity only
            under reduced motion. The text label is the static cue. */}
        <span className="grid place-items-center">
          <span
            aria-hidden="true"
            className={cn(
              "[grid-area:1/1] transition-[opacity,filter,transform] duration-300 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:scale-100 motion-reduce:blur-[0px]",
              copied ? "scale-100 opacity-100 blur-[0px]" : "scale-[0.25] opacity-0 blur-[4px]",
            )}
          >
            <Check className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
          </span>
          <span
            aria-hidden="true"
            className={cn(
              "[grid-area:1/1] transition-[opacity,filter,transform] duration-300 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:scale-100 motion-reduce:blur-[0px]",
              copied ? "scale-[0.25] opacity-0 blur-[4px]" : "scale-100 opacity-100 blur-[0px]",
            )}
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </span>
        <span className="sr-only sm:not-sr-only">{copied ? "Copied" : "Copy"}</span>
      </button>
      {onRetry && !keyRequired && (
        <button
          type="button"
          onClick={() => onRetry(message)}
          aria-label="Regenerate answer"
          title="Regenerate"
          className="ring-focus inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  ) : null;

  return (
    <CitationPopoverProvider>
      <article className="group/message">
        <div className="mb-1.5 flex items-center gap-2 text-[13px] font-semibold text-[var(--text)]">
          <span
            aria-hidden="true"
            className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[var(--accent-soft)] text-[var(--accent-text)]"
          >
            <Sparkles className="h-3 w-3" aria-hidden="true" />
          </span>
          <span>Contexta</span>
        </div>

        {streaming && !text ? (
          <div className="py-1">
            <TypingDots />
          </div>
        ) : keyRequired ? (
          <KeyRequiredCard promptText={text || undefined} onAddKey={onAddKey} />
        ) : notInDocument ? (
          <div aria-live={streaming ? "polite" : undefined}>
            <p className="text-[15px] text-[var(--text)]">
              {tag === "PARTIAL"
                ? "This isn’t fully in your document."
                : "This isn’t in your document."}
            </p>
            {text && (
              <p className="mt-1 whitespace-pre-wrap text-[14px] leading-relaxed text-[var(--text-muted)]">
                {text}
              </p>
            )}
            {streaming && <span className="stream-caret" aria-hidden="true" />}
          </div>
        ) : (
          <div aria-live={streaming ? "polite" : undefined}>
            {failed ? (
              <div className="flex flex-wrap items-center gap-2 text-[14px] text-[var(--text-muted)]">
                <span>{text || "That answer didn’t come through."}</span>
                {onRetry && (
                  <button
                    type="button"
                    onClick={() => onRetry(message)}
                    className="ring-focus inline-flex items-center gap-1 rounded font-medium text-[var(--accent-text)] underline-offset-2 hover:underline"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Try again
                  </button>
                )}
              </div>
            ) : (
              <>
                <Markdown
                  citations={citations}
                  activeCitation={citationFocus.n}
                  activeOrigin={citationFocus.origin}
                  streaming={streaming}
                  onActivateCitation={handleActivateCitation}
                  onJumpToSource={onJumpToSource}
                >
                  {text}
                </Markdown>
                {streaming && <span className="stream-caret" aria-hidden="true" />}
              </>
            )}
          </div>
        )}

        {showSearch && !keyRequired && (
          <button
            type="button"
            onClick={() => {
              if (webSearching) return;
              onSearchWeb?.(message);
            }}
            aria-disabled={webSearching}
            className="ring-focus mt-3 inline-flex min-h-[36px] items-center gap-2 rounded-full border border-[var(--accent)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--accent-text)] transition-colors duration-150 hover:bg-[var(--accent-soft)] aria-disabled:pointer-events-none aria-disabled:opacity-60"
          >
            <Globe className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            {webSearching ? "Searching…" : "Search the web?"}
          </button>
        )}

        {!failed && (!notInDocument || !streaming) && (
          <div className="mt-2.5">
            {!notInDocument && !keyRequired && streaming ? (
              <div className="flex min-h-[28px] items-center justify-between gap-3">
                <FindingSources count={citations.length} />
              </div>
            ) : !notInDocument && !keyRequired && citations.length > 0 ? (
              <SourcesFooter
                citations={citations}
                handlers={citationHandlers}
                actions={copyButton}
              />
            ) : (
              <div className="flex min-h-[28px] items-center justify-start gap-3">
                {copyButton}
              </div>
            )}
          </div>
        )}
      </article>
    </CitationPopoverProvider>
  );
}
