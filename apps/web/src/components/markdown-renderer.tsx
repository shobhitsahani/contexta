"use client";

import * as React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { type Source } from "@contexta/shared";
import { Copy, Check } from "lucide-react";

interface MarkdownRendererProps {
  content: string;
  sources?: Source[];
  onCitationClick?: (n: number) => void;
  isUser?: boolean;
}

function renderTextWithCitations(
  text: string,
  onCitationClick?: (n: number) => void,
  isUser?: boolean,
): React.ReactNode {
  const parts = text.split(/(\[\d+\])/g);
  if (parts.length === 1) return text;

  return parts.map((part, idx) => {
    const match = part.match(/^\[(\d+)\]$/);
    if (!match) return part;
    const n = parseInt(match[1], 10);
    return (
      <button
        key={`cite-${idx}-${n}`}
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onCitationClick?.(n);
        }}
        title={`Inspect source [${n}]`}
        aria-label={`Inspect source citation ${n}`}
        className={
          isUser
            ? "inline-flex items-center justify-center rounded-full bg-white/20 px-1.5 py-0.5 mx-0.5 font-mono text-[11px] font-semibold text-white hover:bg-white/30 transition-colors"
            : "inline-flex items-center justify-center rounded-full bg-[var(--accent-tint)] px-1.5 py-0.5 mx-0.5 font-mono text-[11px] font-semibold text-[var(--accent)] hover:opacity-80 transition-opacity cursor-pointer"
        }
      >
        [{n}]
      </button>
    );
  });
}

function processChildren(
  children: React.ReactNode,
  onCitationClick?: (n: number) => void,
  isUser?: boolean,
): React.ReactNode {
  return React.Children.map(children, (child) => {
    if (typeof child === "string") {
      return renderTextWithCitations(child, onCitationClick, isUser);
    }
    return child;
  });
}

function CodeBlock({
  className,
  children,
}: {
  className?: string;
  children?: React.ReactNode;
}) {
  const [copied, setCopied] = React.useState(false);
  const codeText = String(children ?? "").replace(/\n$/, "");
  const isInline = !className && !codeText.includes("\n");

  if (isInline) {
    return (
      <code className="rounded-[6px] bg-black/5 dark:bg-white/10 px-1.5 py-0.5 font-mono text-[13px] text-[var(--accent)]">
        {children}
      </code>
    );
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(codeText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="group/code relative my-3 overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--code-bg)] text-[var(--code-fg)]">
      <button
        type="button"
        onClick={handleCopy}
        aria-label="Copy code block"
        className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-[8px] bg-white/10 px-2 py-1 text-[11px] font-medium text-white/80 hover:bg-white/20 hover:text-white transition-colors"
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
      <pre className="overflow-x-auto p-3.5 pr-16 font-mono text-[13px] leading-relaxed">
        <code>{codeText}</code>
      </pre>
    </div>
  );
}

export function MarkdownRenderer({
  content,
  onCitationClick,
  isUser = false,
}: MarkdownRendererProps) {
  return (
    <div className="prose-apple text-[15px] leading-[1.55] break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="mt-4 mb-2 text-[20px] font-semibold tracking-tight first:mt-0">
              {processChildren(children, onCitationClick, isUser)}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="mt-4 mb-2 text-[17px] font-semibold tracking-tight first:mt-0">
              {processChildren(children, onCitationClick, isUser)}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="mt-3 mb-1.5 text-[15px] font-semibold first:mt-0">
              {processChildren(children, onCitationClick, isUser)}
            </h3>
          ),
          h4: ({ children }) => (
            <h4 className="mt-2.5 mb-1 text-[14px] font-semibold first:mt-0">
              {processChildren(children, onCitationClick, isUser)}
            </h4>
          ),
          p: ({ children }) => (
            <p className="mb-2.5 last:mb-0">
              {processChildren(children, onCitationClick, isUser)}
            </p>
          ),
          ul: ({ children }) => (
            <ul className="my-2 ml-4 list-disc space-y-1">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="my-2 ml-4 list-decimal space-y-1">{children}</ol>
          ),
          li: ({ children }) => (
            <li className="leading-[1.5]">
              {processChildren(children, onCitationClick, isUser)}
            </li>
          ),
          blockquote: ({ children }) => (
            <blockquote className="my-2.5 border-l-2 border-[var(--accent)] pl-3 text-[var(--text-secondary)] italic">
              {children}
            </blockquote>
          ),
          strong: ({ children }) => (
            <strong className="font-semibold">
              {processChildren(children, onCitationClick, isUser)}
            </strong>
          ),
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className={
                isUser
                  ? "underline underline-offset-2 text-white"
                  : "text-[var(--accent)] underline underline-offset-2 hover:opacity-80"
              }
            >
              {children}
            </a>
          ),
          code: ({ className, children }) => (
            <CodeBlock className={className}>{children}</CodeBlock>
          ),
          pre: ({ children }) => <>{children}</>,
          table: ({ children }) => (
            <div className="my-3 overflow-x-auto rounded-[12px] border border-[var(--border)]">
              <table className="w-full text-left text-[13px]">{children}</table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border-b border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-2 font-semibold">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border-b border-[var(--border)] px-3 py-2 last:border-b-0">
              {processChildren(children, onCitationClick, isUser)}
            </td>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
