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

const NON_SEARCH_WEB_NOUNS =
  "(?!\\s+(?:app|apps|page|pages|site|sites|server|servers|client|clients|ui|browser|browsers|socket|sockets|hook|hooks|api|apis|dev|framework|frameworks))";

const WEB_TARGET = `(?:(?:the\\s+)?(?:web|internet)${NON_SEARCH_WEB_NOUNS}|online)`;

const COMMAND_PREFIX =
  `\\b(?:please\\s+)?(?:use|search|check|look(?:\\s+(?:it|this|that))?\\s+up|look|browse|find|answer|get)\\b`;

/**
 * True when the user explicitly asks to use the web in their own words
 * ("use the web", "search it on the web", "google it", "use the web for X").
 * Typing the request bypasses waiting on the "Search the web?" button —
 * only when the user explicitly asks for the web.
 */
export function isWebSearchRequest(content: string): boolean {
  const text = content.trim().toLowerCase();
  if (!text) return false;
  return (
    /\bweb search\b/.test(text) ||
    new RegExp(`\\buse\\s+(?:the\\s+)?(?:web|internet)${NON_SEARCH_WEB_NOUNS}`).test(text) ||
    new RegExp(`${COMMAND_PREFIX}[^?.!]{0,35}\\b(?:on|from)\\s+${WEB_TARGET}`).test(text) ||
    new RegExp(`${COMMAND_PREFIX}[^?.!]{0,25}\\b${WEB_TARGET}`).test(text) ||
    new RegExp(`\\b(?:from|on)\\s+the\\s+web${NON_SEARCH_WEB_NOUNS}\\b`).test(text) ||
    /\bgoogle\s+(?:it|this|that)\b/.test(text) ||
    /\bgoogle\b[^?.!]{0,30}\b(?:online|internet|web)\b/.test(text)
  );
}

const PURE_FOLLOWUP_REMAINDER =
  /^(?:yes|yeah|yep|ok|okay|sure|please|pls|just|now|instead|it|this|that|up|for|to|about|on|this topic|that topic|this question|that question|me|answer)+$/i;

/**
 * Extract an explicit standalone query from a web-search message when the
 * user combines a question with "use the web" (e.g. "what is X? use the web"
 * or "use the web to find X"). Returns null for pure follow-up commands
 * like "use the web" or "search it on the web" that refer to the prior turn.
 */
export function extractWebSearchQuery(content: string): string | null {
  const trimmed = content.trim();
  if (!trimmed || !isWebSearchRequest(trimmed)) return null;

  const stripped = trimmed
    .replace(/\b(?:please\s+)?(?:do\s+(?:a|an)\s+)?web\s+search(?:\s+(?:for|on|about))?\b/gi, " ")
    .replace(
      new RegExp(
        `\\b(?:please\\s+)?use\\s+(?:the\\s+)?(?:web|internet)${NON_SEARCH_WEB_NOUNS}(?:\\s+(?:for|to|about))?\\b`,
        "gi",
      ),
      " ",
    )
    .replace(
      new RegExp(
        `\\b(?:please\\s+)?(?:search|check|look|browse|find|answer|get)(?:\\s+(?:it|this|that))?(?:\\s+up)?(?:\\s+(?:on|from))?\\s+(?:the\\s+)?(?:web|internet|online)${NON_SEARCH_WEB_NOUNS}(?:\\s+(?:for|to|about))?\\b`,
        "gi",
      ),
      " ",
    )
    .replace(/\b(?:please\s+)?(?:from|on)\s+the\s+web\b/gi, " ")
    .replace(/\b(?:please\s+)?google(?:\s+(?:it|this|that))?(?:\s+online)?(?:\s+for)?\b/gi, " ")
    .replace(/^[\s,.;:!?-]+|[\s,.;:-]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!stripped || PURE_FOLLOWUP_REMAINDER.test(stripped)) {
    return null;
  }
  const tokens = stripped
    .replace(/[?.!,]+/g, "")
    .trim()
    .split(/\s+/)
    .filter((w) => !PURE_FOLLOWUP_REMAINDER.test(w));

  return tokens.length > 0 ? stripped : null;
}
