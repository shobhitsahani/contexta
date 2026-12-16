/**
 * Product limits shared by the API and the web client.
 *
 * Every limit lives here; nothing else hard-codes these numbers.
 * See docs/decisions.md for the reasoning behind each value.
 */
export const LIMITS = {
  FREE_QUESTIONS_PER_USER: 10,
  FREE_WEB_SEARCHES_PER_USER: 10,
  FREE_VOICE_SECONDS_CAP: 180,
  WEB_SEARCH_COST_IN_QUESTIONS: 1,
  MAX_DOCS_PER_CHAT_FREE: 5,
  MAX_DOCS_PER_CHAT_BYOK: 10,
  MAX_FILE_SIZE_MB: 10,
  MAX_PAGES_PER_DOC: 60,
  MAX_CONTEXT_TOKENS_FREE: 120_000,
  MAX_CONTEXT_TOKENS_BYOK: 400_000,
  HISTORY_RECENT_MESSAGES: 8,
  SUMMARIZE_WHEN_MESSAGES_EXCEED: 14,
  SCANNED_PAGE_TEXT_THRESHOLD_CHARS: 40,
  SCANNED_PAGE_RATIO_THRESHOLD: 0.5,
  DEMO_QUESTIONS_PER_IP_PER_DAY: 5,
  IP_RATE_LIMIT_PER_MINUTE: 20,
  SIGNUPS_PER_IP_PER_DAY: 5,
  UPLOADS_PER_USER_PER_DAY: 30,
  SESSION_TTL_DAYS: 7,
  EMAIL_TOKEN_TTL_MINUTES: 60,
  // Bookmarks (LibreChat-style conversation tags)
  BOOKMARKS_PER_USER: 50,
  BOOKMARKS_PER_CHAT: 20,
  BOOKMARK_NAME_MAX: 128,
  BOOKMARK_DESCRIPTION_MAX: 1048,
} as const;

export const MAX_FILE_SIZE = LIMITS.MAX_FILE_SIZE_MB * 1024 * 1024;
export const MAX_PAGES = LIMITS.MAX_PAGES_PER_DOC;
export const SESSION_TTL = 60 * 60 * 24 * LIMITS.SESSION_TTL_DAYS;

export const DEFAULT_MODELS = {
  gemini: "gemini-3.5-flash-lite",
  openai: "gpt-4.1-mini",
  anthropic: "claude-sonnet-4-5",
  embedding: "gemini-embedding-001",
} as const;

export type Limits = typeof LIMITS;
