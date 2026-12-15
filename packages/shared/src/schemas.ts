import { z } from "zod";

/* ------------------------------------------------------------------ */
/* Common primitives                                                  */
/* ------------------------------------------------------------------ */

export const uuidSchema = z.string().uuid();
export const nonEmptyString = z.string().min(1);

/* ------------------------------------------------------------------ */
/* Error contract (shared by API and UI)                              */
/* ------------------------------------------------------------------ */

export const ErrorCodeSchema = z.enum([
  "BAD_REQUEST",
  "VALIDATION_ERROR",
  "UNAUTHORIZED",
  "EMAIL_NOT_VERIFIED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "KEY_REQUIRED",
  "RATE_LIMITED",
  "PROVIDER_KEY_INVALID",
  "PROVIDER_UNAVAILABLE",
  "INVALID_DOCUMENT",
  "DOCUMENT_NOT_READY",
  "FILE_TOO_LARGE",
  "UNSUPPORTED_TYPE",
  "INGESTION_FAILED",
  "INTERNAL_ERROR",
  "DOC_LIMIT_REACHED",
  "DOC_TOO_MANY_PAGES",
  "PRIVACY_ACK_REQUIRED",
  "CHAT_CONTEXT_FULL",
  "DOCS_STILL_PROCESSING",
  "NO_READY_DOCUMENTS",
  "LLM_KEY_INVALID",
  "LLM_RATE_LIMITED",
  "LLM_MODEL_NOT_FOUND",
  "LLM_CONTEXT_TOO_LONG",
  "LLM_PROVIDER_DOWN",
  "LLM_BLOCKED_CONTENT",
  "WEB_SEARCH_NOT_ALLOWED",
  "SEARCH_PROVIDER_DOWN",
  "SEARCH_RATE_LIMITED",
  "QUOTA_EXHAUSTED_BYOK_REQUIRED",
  "SERVER_BUSY_TRY_BYOK",
  "REQUEST_IN_PROGRESS",
  "DEMO_SESSION_REQUIRED",
  "DEMO_LIMIT_REACHED",
  "ACCOUNT_DELETE_CONFIRMATION_REQUIRED",
  "BOOKMARK_NAME_TAKEN",
  "UNKNOWN",
]);
export type ErrorCodeType = z.infer<typeof ErrorCodeSchema>;

export const APIErrorSchema = z.object({
  error: z.object({
    code: ErrorCodeSchema,
    message: z.string(),
  }),
});
export type APIError = z.infer<typeof APIErrorSchema>;

export class ContextaError extends Error {
  public readonly code: string;
  public readonly status: number;

  constructor({
    code,
    message,
    status = 500,
  }: {
    code: string;
    message: string;
    status?: number;
  }) {
    super(message);
    this.name = "ContextaError";
    this.code = code;
    this.status = status;
  }
}

/* ------------------------------------------------------------------ */
/* Auth                                                               */
/* ------------------------------------------------------------------ */

export const SignupRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(1).optional(),
});
export type SignupRequest = z.infer<typeof SignupRequestSchema>;

export const LoginRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const GoogleLoginRequestSchema = z.object({
  credential: z.string().min(1),
});
export type GoogleLoginRequest = z.infer<typeof GoogleLoginRequestSchema>;

export const VerifyEmailRequestSchema = z.object({
  email: z.string().email(),
  token: z.string().min(1),
});
export type VerifyEmailRequest = z.infer<typeof VerifyEmailRequestSchema>;

export const ForgotPasswordRequestSchema = z.object({
  email: z.string().email(),
});
export type ForgotPasswordRequest = z.infer<typeof ForgotPasswordRequestSchema>;

export const ResetPasswordRequestSchema = z.object({
  token: z.string().min(1),
  password: z.string().min(8),
});
export type ResetPasswordRequest = z.infer<typeof ResetPasswordRequestSchema>;

export const UserSchema = z.object({
  id: uuidSchema,
  email: z.string().email(),
  name: z.string().nullable(),
  emailVerified: z.boolean().default(false),
  image: z.string().url().nullable().optional(),
  createdAt: z.string().datetime(),
});
export type User = z.infer<typeof UserSchema>;

export const AuthResponseSchema = z.object({
  user: UserSchema,
  token: z.string().optional(),
});
export type AuthResponse = z.infer<typeof AuthResponseSchema>;

/* ------------------------------------------------------------------ */
/* Privacy notice                                                     */
/* ------------------------------------------------------------------ */

/** Bump this whenever the notice text changes; stored with the consent. */
export const PRIVACY_NOTICE_VERSION = "2026-12-06";

export const PRIVACY_NOTICE_TEXT = [
  "Contexta uses Google's Gemini API to read your documents and answer questions.",
  "On the free plan, Google may use the content you upload and the questions you ask to improve its products.",
  "Do not upload confidential, personal, or sensitive files while you are on the free plan.",
  "If you add your own provider key, your documents are sent to the provider you chose under their terms.",
].join(" ");

export const PrivacyAckRequestSchema = z.object({
  version: z.string().min(1).max(40).optional(),
});
export type PrivacyAckRequest = z.infer<typeof PrivacyAckRequestSchema>;

/* ------------------------------------------------------------------ */
/* Documents                                                          */
/* ------------------------------------------------------------------ */

export const DocumentStatusSchema = z.enum([
  "uploaded",
  "processing",
  "queued",
  "parsing",
  "embedding",
  "ready",
  "failed",
]);
export type DocumentStatus = z.infer<typeof DocumentStatusSchema>;

export const DocumentSchema = z.object({
  id: uuidSchema,
  userId: uuidSchema.nullable(),
  name: nonEmptyString,
  mime: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  status: DocumentStatusSchema,
  error: z.string().nullable().optional(),
  pageCount: z.number().int().nonnegative().nullable().optional(),
  isDemo: z.boolean().default(false),
  summaryStatus: z.enum(["pending", "ready", "failed", "skipped"]).default("pending"),
  createdAt: z.string(),
});
export type Document = z.infer<typeof DocumentSchema>;

export const UploadResponseSchema = z.object({
  id: uuidSchema,
  status: z.enum(["uploaded", "queued"]),
});
export type UploadResponse = z.infer<typeof UploadResponseSchema>;

export const DocumentSummarySectionSchema = z.object({
  title: nonEmptyString,
  pageStart: z.number().int().nonnegative().nullable().optional(),
  pageEnd: z.number().int().nonnegative().nullable().optional(),
  summary: nonEmptyString,
});
export type DocumentSummarySection = z.infer<typeof DocumentSummarySectionSchema>;

export const DocumentSummarySchema = z.object({
  overview: nonEmptyString,
  keyPoints: z.array(nonEmptyString),
  sections: z.array(DocumentSummarySectionSchema),
});
export type DocumentSummary = z.infer<typeof DocumentSummarySchema>;

/* ------------------------------------------------------------------ */
/* Chats                                                              */
/* ------------------------------------------------------------------ */

export const ChatSchema = z.object({
  id: uuidSchema,
  userId: uuidSchema.nullable(),
  title: nonEmptyString,
  pinned: z.boolean().default(false),
  documentIds: z.array(uuidSchema).default([]),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Chat = z.infer<typeof ChatSchema>;

export const CreateChatRequestSchema = z.object({
  documentIds: z.array(uuidSchema).optional().default([]),
});
export type CreateChatRequest = z.infer<typeof CreateChatRequestSchema>;

export const PatchChatRequestSchema = z.object({
  title: z.string().min(1).optional(),
  pinned: z.boolean().optional(),
});
export type PatchChatRequest = z.infer<typeof PatchChatRequestSchema>;

/* ------------------------------------------------------------------ */
/* Messages / chat stream                                             */
/* ------------------------------------------------------------------ */

export const SourceSchema = z.object({
  n: z.number().int().positive(),
  documentId: uuidSchema,
  fileName: nonEmptyString,
  page: z.number().int().nonnegative().nullable(),
  snippet: nonEmptyString,
});
export type Source = z.infer<typeof SourceSchema>;

export const MessageSchema = z.object({
  id: uuidSchema,
  chatId: uuidSchema,
  role: z.enum(["user", "assistant"]),
  content: z.string(),
  sources: z.array(SourceSchema).default([]),
  tokensIn: z.number().int().nonnegative().nullable().optional(),
  tokensOut: z.number().int().nonnegative().nullable().optional(),
  createdAt: z.string(),
});
export type Message = z.infer<typeof MessageSchema>;

export const SendMessageRequestSchema = z.object({
  content: z.string().min(1),
});
export type SendMessageRequest = z.infer<typeof SendMessageRequestSchema>;

/* SSE stream event types (plan.md 13.3 / 14.5 / 14.9)               */
export const StreamEventDeltaSchema = z.object({
  type: z.literal("delta"),
  delta: z.string(),
});
export type StreamEventDelta = z.infer<typeof StreamEventDeltaSchema>;

export const StreamEventSourcesSchema = z.object({
  type: z.literal("sources"),
  sources: z.array(SourceSchema),
});
export type StreamEventSources = z.infer<typeof StreamEventSourcesSchema>;

/** Phase 7: status line parsed from the answer. */
export const StreamEventStatusSchema = z.object({
  type: z.literal("status"),
  tag: z.enum(["ANSWERED", "PARTIAL", "NOT_IN_DOC"]),
});
export type StreamEventStatus = z.infer<typeof StreamEventStatusSchema>;

export const WebSourceSchema = z.object({
  title: z.string(),
  url: z.string().url(),
});
export type WebSource = z.infer<typeof WebSourceSchema>;

export const StreamEventWebSourcesSchema = z.object({
  type: z.literal("web_sources"),
  items: z.array(WebSourceSchema),
});
export type StreamEventWebSources = z.infer<typeof StreamEventWebSourcesSchema>;

export const StreamEventUsageSchema = z.object({
  type: z.literal("usage"),
  tokensIn: z.number().int().nonnegative(),
  tokensOut: z.number().int().nonnegative(),
});
export type StreamEventUsage = z.infer<typeof StreamEventUsageSchema>;

export const StreamEventDoneSchema = z.object({
  type: z.literal("done"),
  messageId: uuidSchema.optional(),
  freeQuestionsRemaining: z.number().int().nonnegative().optional(),
  offerWebSearch: z.boolean().optional(),
});
export type StreamEventDone = z.infer<typeof StreamEventDoneSchema>;

export const StreamEventErrorSchema = z.object({
  type: z.literal("error"),
  code: z.string(),
  message: z.string(),
});
export type StreamEventError = z.infer<typeof StreamEventErrorSchema>;

export const StreamEventSchema = z.discriminatedUnion("type", [
  StreamEventStatusSchema,
  StreamEventDeltaSchema,
  StreamEventSourcesSchema,
  StreamEventWebSourcesSchema,
  StreamEventUsageSchema,
  StreamEventDoneSchema,
  StreamEventErrorSchema,
]);
export type StreamEvent = z.infer<typeof StreamEventSchema>;

/* ------------------------------------------------------------------ */
/* Settings / BYOK                                                    */
/* ------------------------------------------------------------------ */

export const ProviderSchema = z.enum(["anthropic", "openai", "gemini"]);
export type Provider = z.infer<typeof ProviderSchema>;

export const ProviderKeyRequestSchema = z.object({
  provider: ProviderSchema,
  apiKey: z.string().min(1),
});
export type ProviderKeyRequest = z.infer<typeof ProviderKeyRequestSchema>;

export const ProviderKeySchema = z.object({
  provider: ProviderSchema,
  createdAt: z.string(),
});
export type ProviderKey = z.infer<typeof ProviderKeySchema>;

/**
 * BYOK keys stored in `llm_keys`. `openai_compatible` covers any provider that
 * speaks the OpenAI chat-completions API (Ollama, OpenRouter, vLLM, ...).
 */
export const LlmProviderSchema = z.enum([
  "gemini",
  "openai",
  "anthropic",
  "openai_compatible",
]);
export type LlmProvider = z.infer<typeof LlmProviderSchema>;

export const LlmKeyRequestSchema = z
  .object({
    provider: LlmProviderSchema,
    model: z.string().trim().min(1).max(160),
    apiKey: z.string().trim().min(8).max(500),
    baseUrl: z.string().trim().url().max(500).optional(),
  })
  .refine(
    (value) => value.provider !== "openai_compatible" || Boolean(value.baseUrl),
    {
      message: "A base URL is required for OpenAI-compatible providers.",
      path: ["baseUrl"],
    },
  );
export type LlmKeyRequest = z.infer<typeof LlmKeyRequestSchema>;

/** Metadata returned to the client. The key itself is never returned. */
export const LlmKeySchema = z.object({
  provider: LlmProviderSchema,
  model: z.string(),
  baseUrl: z.string().nullable(),
  keyLast4: z.string(),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
});
export type LlmKey = z.infer<typeof LlmKeySchema>;

export const LlmModelSuggestionSchema = z.object({
  provider: LlmProviderSchema,
  models: z.array(z.string()),
});
export type LlmModelSuggestion = z.infer<typeof LlmModelSuggestionSchema>;

/* ------------------------------------------------------------------ */
/* Usage                                                              */
/* ------------------------------------------------------------------ */

export const UsageSchema = z.object({
  freeTokensUsed: z.number().int().nonnegative().default(0),
  freeTokensCap: z.number().int().nonnegative(),
  hasOwnKey: z.boolean().default(false),
});
export type Usage = z.infer<typeof UsageSchema>;

/* ------------------------------------------------------------------ */
/* Voice Input (AssemblyAI Streaming STT)                             */
/* ------------------------------------------------------------------ */

export const VoiceKeyRequestSchema = z.object({
  apiKey: z.string().trim().min(8).max(500),
});
export type VoiceKeyRequest = z.infer<typeof VoiceKeyRequestSchema>;

export const VoiceKeyStatusSchema = z.object({
  configured: z.boolean(),
  createdAt: z.string().nullable(),
});
export type VoiceKeyStatus = z.infer<typeof VoiceKeyStatusSchema>;

export const VoiceUsageSchema = z.object({
  freeSecondsUsed: z.number().int().nonnegative(),
  freeSecondsCap: z.number().int().nonnegative(),
  freeSecondsRemaining: z.number().int().nonnegative(),
  hasOwnKey: z.boolean(),
  keyRequired: z.boolean(),
});
export type VoiceUsage = z.infer<typeof VoiceUsageSchema>;

export const VoiceTokenResponseSchema = z.object({
  token: z.string(),
  expiresInSeconds: z.number().int().positive(),
  keySource: z.enum(["server", "byok"]),
  remainingFreeSeconds: z.number().int().nonnegative().nullable(),
});
export type VoiceTokenResponse = z.infer<typeof VoiceTokenResponseSchema>;

export const VoiceUsageRecordRequestSchema = z.object({
  secondsUsed: z.number().int().min(1).max(3600),
});
export type VoiceUsageRecordRequest = z.infer<typeof VoiceUsageRecordRequestSchema>;

/* ------------------------------------------------------------------ */
/* Web Search BYOK (Tavily)                                           */
/* ------------------------------------------------------------------ */

export const TavilyKeyRequestSchema = z.object({
  apiKey: z.string().trim().min(8).max(500),
});
export type TavilyKeyRequest = z.infer<typeof TavilyKeyRequestSchema>;

export const TavilyKeyStatusSchema = z.object({
  configured: z.boolean(),
  createdAt: z.string().nullable(),
});
export type TavilyKeyStatus = z.infer<typeof TavilyKeyStatusSchema>;

export const WebSearchUsageSchema = z.object({
  freeSearchesUsed: z.number().int().nonnegative(),
  freeSearchesCap: z.number().int().nonnegative(),
  freeSearchesRemaining: z.number().int().nonnegative(),
  hasOwnTavilyKey: z.boolean(),
  keyRequired: z.boolean(),
});
export type WebSearchUsage = z.infer<typeof WebSearchUsageSchema>;

/* ------------------------------------------------------------------ */
/* API route constants                                                */
/* ------------------------------------------------------------------ */

export const API_ROUTES = {
  auth: {
    signup: "/auth/signup",
    login: "/auth/login",
    google: "/auth/google",
    logout: "/auth/logout",
    verify: "/auth/verify",
    forgot: "/auth/forgot-password",
    reset: "/auth/reset-password",
  },
  documents: {
    list: "/documents",
    byId: (id: string) => `/documents/${id}`,
    summary: (id: string) => `/documents/${id}/summary`,
  },
  chats: {
    list: "/chats",
    byId: (id: string) => `/chats/${id}`,
    messages: (id: string) => `/chats/${id}/messages`,
    webSearch: (id: string) => `/chats/${id}/web-search`,
    documents: (id: string) => `/chats/${id}/documents`,
    document: (id: string, documentId: string) =>
      `/chats/${id}/documents/${documentId}`,
    bookmarks: (id: string) => `/chats/${id}/bookmarks`,
  },
  bookmarks: {
    list: "/bookmarks",
    byId: (id: string) => `/bookmarks/${id}`,
  },
  messages: {
    webSearch: (id: string) => `/messages/${id}/web-search`,
  },
  account: {
    me: "/me",
    export: "/me/export",
    delete: "/me",
    privacyAck: "/me/privacy-ack",
  },
  demo: {
    session: "/demo/session",
    messages: "/demo/messages",
  },
  settings: {
    providerKey: "/settings/provider-key",
    llmKey: "/settings/llm-key",
    llmKeyTest: "/settings/llm-key/test",
    llmModels: "/settings/llm-models",
    voiceKey: "/settings/voice-key",
    webSearchKey: "/settings/web-search-key",
  },
  webSearch: {
    usage: "/web-search/usage",
  },
  voice: {
    token: "/voice/token",
    usage: "/voice/usage",
  },
  usage: "/usage",
  health: "/health",
} as const;
