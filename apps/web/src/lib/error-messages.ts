import { type ErrorCode } from "@contexta/shared";

/**
 * The single code → plain-language map for the whole web app.
 * Add a new API code here before rendering it anywhere.
 */
export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  BAD_REQUEST: "That request didn’t look right. Check the details and try again.",
  VALIDATION_ERROR: "Some of the details need fixing before we can continue.",
  UNAUTHORIZED: "Please sign in to continue.",
  EMAIL_NOT_VERIFIED: "Please verify your email address first. Check your inbox.",
  FORBIDDEN: "You don’t have access to that.",
  NOT_FOUND: "We couldn’t find that. It may have been removed.",
  CONFLICT: "That change conflicts with something else. Refresh and try again.",
  KEY_REQUIRED: "You’ve used your free questions. Add your own API key to keep going.",
  RATE_LIMITED: "Too many requests. Give it a moment, then try again.",
  PROVIDER_KEY_INVALID: "That API key didn’t work. Check it and try again.",
  PROVIDER_UNAVAILABLE: "The AI provider isn’t available right now. Try again shortly.",
  PROVIDER_ERROR: "The AI provider returned an error. Try again shortly.",
  INVALID_DOCUMENT: "That file couldn’t be read. Try another PDF, DOCX, or TXT file.",
  DOCUMENT_NOT_READY: "That document is still being read. Try again in a moment.",
  FILE_TOO_LARGE: "That file is too large. Check the size limit and try a smaller file.",
  UNSUPPORTED_TYPE: "That file type isn’t supported. Use a PDF, DOCX, or TXT file.",
  INGESTION_FAILED: "We couldn’t read that document. Try uploading it again.",
  INTERNAL_ERROR: "Something went wrong on our side. Try again in a moment.",
  DOC_LIMIT_REACHED: "This chat has reached its document limit.",
  DOC_TOO_MANY_PAGES: "That document has too many pages. Try a shorter one.",
  PRIVACY_ACK_REQUIRED: "Please accept the privacy notice before uploading.",
  CHAT_CONTEXT_FULL: "This chat is full. Start a new chat to keep going.",
  DOCS_STILL_PROCESSING: "Your documents are still being read. Try again in a moment.",
  NO_READY_DOCUMENTS: "Add a document first — there’s nothing ready to answer from yet.",
  LLM_KEY_INVALID: "That API key didn’t work. Check it and try again.",
  LLM_RATE_LIMITED: "Your AI provider is rate limiting requests. Try again shortly.",
  LLM_MODEL_NOT_FOUND: "That model name wasn’t found. Check the model id and try again.",
  LLM_CONTEXT_TOO_LONG: "This conversation is too long for the model. Start a new chat.",
  LLM_PROVIDER_DOWN: " Your AI provider is down right now. Try again shortly.",
  LLM_BLOCKED_CONTENT: "The provider blocked that request. Try rephrasing your question.",
  WEB_SEARCH_NOT_ALLOWED: "Web search isn’t available for this chat. Sign up or add your own key.",
  WEB_SEARCH_KEY_REQUIRED: "You’ve used your 10 free web searches. Add your Tavily API key in the Web panel to keep searching.",
  SEARCH_PROVIDER_DOWN: "Web search is unavailable right now. Try again shortly.",
  SEARCH_RATE_LIMITED: "Web search is busy. Try again in a moment.",
  QUOTA_EXHAUSTED_BYOK_REQUIRED:
    "You’ve used your free questions. Add your own API key to keep going.",
  SERVER_BUSY_TRY_BYOK:
    "The free service is busy today. Try again later or add your own API key.",
  REQUEST_IN_PROGRESS: "An answer is already in progress. Wait for it to finish.",
  DEMO_SESSION_REQUIRED: "Start a demo session first.",
  DEMO_LIMIT_REACHED: "You’ve reached the demo limit. Sign up to keep chatting.",
  ACCOUNT_DELETE_CONFIRMATION_REQUIRED: "Type DELETE to confirm account deletion.",
  BOOKMARK_NAME_TAKEN: "You already have a bookmark with that name. Pick another.",
};

const FALLBACK = "Something went wrong. Please try again.";

export function messageForCode(code?: string | null, fallback?: string | null): string {
  if (code && code in ERROR_MESSAGES) {
    return ERROR_MESSAGES[code as ErrorCode];
  }
  return fallback?.trim() || FALLBACK;
}

/** Read a code/message pair from an API or network error. */
export function messageForError(error: unknown, fallback?: string): string {
  if (typeof error === "string") return error.trim() || fallback || FALLBACK;
  if (error && typeof error === "object") {
    const value = error as { code?: string; message?: string };
    if (value.code && value.code in ERROR_MESSAGES) {
      return ERROR_MESSAGES[value.code as ErrorCode];
    }
    if (value.message) return value.message;
  }
  return fallback || FALLBACK;
}

export function isByokRequired(code?: string | null): boolean {
  return (
    code === "KEY_REQUIRED" ||
    code === "QUOTA_EXHAUSTED_BYOK_REQUIRED" ||
    code === "SERVER_BUSY_TRY_BYOK"
  );
}
