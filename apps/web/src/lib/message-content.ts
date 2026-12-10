import { type StatusTag } from "@contexta/shared";

const STATUS_LINE = /^\s*STATUS:\s*(ANSWERED|PARTIAL|NOT_IN_DOC)\s*$/i;

/**
 * Persisted assistant content keeps the protocol line the stream hides.
 * Strip it before display so a reload never shows "STATUS: ANSWERED".
 */
export function stripStatusLine(content: string): {
  content: string;
  tag: StatusTag | null;
} {
  const normalized = content.replace(/\r\n/g, "\n");
  const [first, ...rest] = normalized.split("\n");
  const match = first?.match(STATUS_LINE);
  if (!match) return { content: normalized, tag: null };
  return {
    content: rest.join("\n").replace(/^\n+/, ""),
    tag: match[1]!.toUpperCase() as StatusTag,
  };
}

export function answerTag(message: {
  statusTag?: string | null;
  kind?: string | null;
  content: string;
}): StatusTag | null {
  if (message.statusTag === "ANSWERED" || message.statusTag === "PARTIAL" || message.statusTag === "NOT_IN_DOC") {
    return message.statusTag;
  }
  return stripStatusLine(message.content).tag;
}

export function answerText(content: string): string {
  return stripStatusLine(content).content.trim();
}

export function isWebAnswer(message: { kind?: string | null }): boolean {
  return message.kind === "web_answer";
}
