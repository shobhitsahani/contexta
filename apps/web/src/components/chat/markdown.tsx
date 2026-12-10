"use client";

import * as React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy } from "lucide-react";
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

export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn("message-markdown", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children: linkChildren, ...props }) => (
            <a href={href} target="_blank" rel="noopener noreferrer" {...props}>
              {linkChildren}
              <span className="sr-only"> (opens in new tab)</span>
            </a>
          ),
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
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
