"use client";

import * as React from "react";
import { type WebSource } from "@contexta/shared";
import { Globe, Loader2 } from "lucide-react";
import {
  CitationPopoverProvider,
  FindingSources,
  SourcesFooter,
  type CitationHandlers,
  type CitationOrigin,
} from "@/components/chat/citations";
import { Markdown } from "@/components/chat/markdown";
import { webCitations } from "@/lib/citations";
import { answerText } from "@/lib/message-content";

interface WebAnswerCardProps {
  id: string;
  content: string;
  sources: WebSource[];
  loading: boolean;
}

export function WebAnswerCard({ id, content, sources, loading }: WebAnswerCardProps) {
  const headingId = `web-answer-${id}`;
  const text = answerText(content);
  const citations = React.useMemo(() => webCitations(sources), [sources]);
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
    webTone: true,
    streaming: loading,
  };

  return (
    <CitationPopoverProvider>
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
              <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              Searching the web…
            </p>
          </div>
        ) : (
          <div className="mt-2.5 text-[15px] text-[var(--text)]" aria-live={loading ? "polite" : undefined}>
            <Markdown
              citations={citations}
              activeCitation={citationFocus.n}
              activeOrigin={citationFocus.origin}
              streaming={loading}
              webTone
              onActivateCitation={handleActivateCitation}
            >
              {text}
            </Markdown>
            {loading && <span className="stream-caret" aria-hidden="true" />}
          </div>
        )}

        {loading && text && sources.length === 0 ? (
          <div className="mt-3 border-t border-[var(--web-border)] pt-2">
            <FindingSources />
          </div>
        ) : sources.length > 0 ? (
          <div className="mt-3 border-t border-[var(--web-border)] pt-1.5">
            {loading ? (
              <FindingSources count={sources.length} />
            ) : (
              <SourcesFooter citations={citations} handlers={citationHandlers} webTone />
            )}
          </div>
        ) : null}
      </section>
    </CitationPopoverProvider>
  );
}
