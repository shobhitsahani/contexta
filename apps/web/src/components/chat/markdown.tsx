"use client";

import * as React from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy } from "lucide-react";
import {
  CitedLink,
  CitedText,
  type CitationHandlers,
  type CitationOrigin,
} from "@/components/chat/citations";
import { type CitationSource, citationForUrl } from "@/lib/citations";
import { cn } from "@/lib/utils";

function CodeBlock({
  language,
  code,
  className,
}: {
  language?: string;
  code: string;
  className?: string;
}) {
  const [copied, setCopied] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard permission denied: keep the code selectable.
    }
  };

  return (
    <div
      className={cn(
        "group/code my-3 overflow-hidden rounded-[10px] border border-[var(--code-border)] bg-[var(--code-bg)]",
        className,
      )}
    >
      <div className="flex items-center justify-between border-b border-[var(--code-border)] px-3 py-1.5">
        <span className="font-mono text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
          {language || "code"}
        </span>
        <button
          type="button"
          onClick={copy}
          aria-label={copied ? "Code copied" : "Copy code"}
          className="ring-focus inline-flex min-h-[24px] items-center gap-1.5 rounded-[5px] px-1.5 py-1 text-[11px] text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
        >
          {copied ? (
            <Check className="h-3 w-3 text-[var(--success)]" aria-hidden="true" />
          ) : (
            <Copy className="h-3 w-3" aria-hidden="true" />
          )}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre tabIndex={0} role="region" aria-label="Code block" className="overflow-x-auto p-3 text-[13px] leading-relaxed text-[var(--code-fg)]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

interface MarkdownProps {
  children: string;
  className?: string;
  /** When set, `[n]` markers render as citation chips instead of text. */
  citations?: CitationSource[];
  activeCitation?: number | null;
  activeOrigin?: CitationOrigin | null;
  streaming?: boolean;
  webTone?: boolean;
  onActivateCitation?: (n: number | null, origin?: CitationOrigin) => void;
  onJumpToSource?: (source: CitationSource) => void;
}

export function Markdown({
  children,
  className,
  citations,
  activeCitation,
  activeOrigin,
  streaming = false,
  webTone = false,
  onActivateCitation,
  onJumpToSource,
}: MarkdownProps) {
  const cited = Boolean((citations && citations.length > 0) || streaming);
  const handlers: CitationHandlers = {
    activeN: activeCitation ?? null,
    activeOrigin: activeOrigin ?? null,
    onActivate: onActivateCitation ?? (() => {}),
    onJump: onJumpToSource,
    webTone,
    streaming,
  };

  // Override identities must stay stable across renders: recreating them
  // remounts answer blocks whenever the active citation changes, which
  // drops chip focus and popover state. Overrides read latest values here.
  const live = React.useRef({ citations, handlers, cited });
  live.current = { citations, handlers, cited };

  const components = React.useMemo<Components>(
    () => {
      const wrap = (nodes: React.ReactNode): React.ReactNode => {
        const { citations: liveCitations, handlers: liveHandlers, cited: liveCited } = live.current;
        return liveCited ? (
          <CitedText citations={liveCitations!} handlers={liveHandlers}>
            {nodes}
          </CitedText>
        ) : (
          nodes
        );
      };
      return {
        a: ({ href, children: linkChildren }) => {
          const { citations: liveCitations, handlers: liveHandlers } = live.current;
          return (
            <CitedLink
              href={href}
              citation={href && liveCitations ? citationForUrl(liveCitations, href) : null}
              citations={liveCitations ?? []}
              handlers={liveHandlers}
            >
              {linkChildren}
            </CitedLink>
          );
        },
        p: ({ children: pChildren }) => <p>{wrap(pChildren)}</p>,
        li: ({ children: liChildren }) => <li>{wrap(liChildren)}</li>,
        blockquote: ({ children: quoteChildren }) => <blockquote>{wrap(quoteChildren)}</blockquote>,
        h1: ({ children: hChildren }) => <h1>{wrap(hChildren)}</h1>,
        h2: ({ children: hChildren }) => <h2>{wrap(hChildren)}</h2>,
        h3: ({ children: hChildren }) => <h3>{wrap(hChildren)}</h3>,
        h4: ({ children: hChildren }) => <h4>{wrap(hChildren)}</h4>,
        pre: ({ children: preChildren }) => {
          const child = React.Children.toArray(preChildren)[0] as
            | React.ReactElement<{ className?: string; children?: React.ReactNode }>
            | undefined;
          const className = child?.props?.className ?? "";
          const language = /language-([\w-]+)/.exec(className)?.[1];
          const code = String(child?.props?.children ?? "").replace(/\n$/, "");
          return <CodeBlock language={language} code={code} />;
        },
        code: ({ className: codeClassName, children: codeChildren, ...props }) => (
          <code className={codeClassName} {...props}>
            {codeChildren}
          </code>
        ),
        table: ({ children: tableChildren }) => (
          <div tabIndex={0} role="region" aria-label="Table" className="my-3 overflow-x-auto rounded-[8px] border border-[var(--border)]">
            <table>{tableChildren}</table>
          </div>
        ),
      };
    },
    [],
  );

  return (
    <div
      className={cn("message-markdown", className)}
      data-cite-active={cited && activeCitation != null ? true : undefined}
    >
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
