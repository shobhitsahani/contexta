"use client";

import { type WebSource } from "@contexta/shared";
import { Globe, Loader2 } from "lucide-react";
import { Markdown } from "@/components/chat/markdown";
import { answerText } from "@/lib/message-content";
import { domainOf } from "@/lib/format";

interface WebAnswerCardProps {
  id: string;
  content: string;
  sources: WebSource[];
  loading: boolean;
}

export function WebAnswerCard({ id, content, sources, loading }: WebAnswerCardProps) {
  const headingId = `web-answer-${id}`;
  const text = answerText(content);

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-[12px] border border-[var(--web-border)] bg-[var(--web-bg)] p-4"
    >
      <div className="flex items-center gap-2">
        <Globe className="h-4 w-4 shrink-0 text-[var(--web-label)]" strokeWidth={1.75} aria-hidden="true" />
        <h3
          id={headingId}
          className="text-[12.5px] font-semibold uppercase tracking-[0.06em] text-[var(--web-label)]"
        >
          From the web, not your document
        </h3>
      </div>

      {loading && !text ? (
        <div className="mt-3 space-y-2" role="status" aria-live="polite">
          <span className="web-shimmer block w-3/4" />
          <span className="web-shimmer block w-1/2" />
          <p className="flex items-center gap-1.5 pt-1 text-[13px] text-[var(--text-muted)]">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            Searching the web…
          </p>
        </div>
      ) : (
        <div className="mt-2.5 text-[15px] text-[var(--text)]" aria-live={loading ? "polite" : undefined}>
          <Markdown>{text}</Markdown>
          {loading && <span className="stream-caret" aria-hidden="true" />}
        </div>
      )}

      {sources.length > 0 && (
        <div className="mt-3 border-t border-[var(--web-border)] pt-2.5">
          <p className="mb-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--web-label)]">
            Sources
          </p>
          <ul className="flex flex-wrap gap-1.5">
            {sources.map((source) => (
              <li key={`${source.url}-${source.title}`}>
                <a
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={source.title}
                  className="ring-focus inline-flex min-h-[24px] max-w-[220px] items-center gap-1 truncate rounded-full border border-[var(--web-border)] bg-[var(--bg)]/40 px-2.5 py-0.5 text-[12px] text-[var(--text)] hover:bg-[var(--bg)]/70"
                >
                  <Globe className="h-3 w-3 shrink-0 text-[var(--web-label)]" aria-hidden="true" />
                  <span className="truncate">{domainOf(source.url) || source.title}</span>
                  <span className="sr-only">(opens in new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
