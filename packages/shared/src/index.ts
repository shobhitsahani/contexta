import { z } from "zod";

import { ERROR_CODES } from "./errors.js";
import {
  DEFAULT_MODELS,
  LIMITS,
  MAX_FILE_SIZE,
  MAX_PAGES,
  SESSION_TTL,
} from "./limits.js";

export { ERROR_CODES };
export type ErrorCode = (typeof ERROR_CODES)[number];

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.enum(ERROR_CODES),
    message: z.string(),
    requestId: z.string().optional(),
  }),
});

export type ApiError = z.infer<typeof apiErrorSchema>;

/** Built-in BYOK providers. Custom OpenAI-compatible endpoints use `LlmProviderSchema`. */
export const providerSchema = z.enum(["gemini", "openai", "anthropic"]);
export type Provider = z.infer<typeof providerSchema>;

export const providerListSchema = z.array(providerSchema);

export const chatTitleSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine(
    (value) =>
      ![...value].some((char) => {
        const code = char.charCodeAt(0);
        return code < 0x20 || code === 0x7f;
      }),
    { message: 'Title cannot contain control characters.' },
  );

export const createChatSchema = z.object({
  title: chatTitleSchema.optional(),
  documentIds: z.array(z.uuid()).max(20).optional().default([]),
});

export type CreateChatInput = z.input<typeof createChatSchema>;
export type CreateChatBody = z.output<typeof createChatSchema>;

export const updateChatSchema = z
  .object({
    title: chatTitleSchema.optional(),
    pinned: z.boolean().optional(),
  })
  .refine((value) => value.title !== undefined || value.pinned !== undefined, {
    message: "Provide at least one of title or pinned.",
  });

export type UpdateChatInput = z.infer<typeof updateChatSchema>;

export const sourceSchema = z.object({
  n: z.number().int().positive(),
  documentId: z.uuid(),
  fileName: z.string(),
  page: z.number().int().positive().nullable(),
  snippet: z.string(),
});

export type MessageSource = z.infer<typeof sourceSchema>;

export const messageRoleSchema = z.enum(["user", "assistant"]);
export type MessageRole = z.infer<typeof messageRoleSchema>;

/** Phase 7: message kinds let the UI style document and web answers apart. */
export const messageKindSchema = z.enum([
  "question",
  "doc_answer",
  "not_in_doc",
  "web_answer",
  "notice",
]);
export type MessageKind = z.infer<typeof messageKindSchema>;

export const statusTagSchema = z.enum(["ANSWERED", "PARTIAL", "NOT_IN_DOC"]);
export type StatusTag = z.infer<typeof statusTagSchema>;

export const webSourceSchema = z.object({
  title: z.string(),
  url: z.string().url(),
  snippet: z.string().optional(),
});
export type WebSource = z.infer<typeof webSourceSchema>;

export const messageSchema = z.object({
  id: z.uuid(),
  chatId: z.uuid(),
  role: messageRoleSchema,
  kind: messageKindSchema.optional(),
  statusTag: statusTagSchema.nullable().optional(),
  parentMessageId: z.uuid().nullable().optional(),
  content: z.string(),
  sources: z.array(sourceSchema).nullable(),
  webSources: z.array(webSourceSchema).nullable().optional(),
  tokensIn: z.number().int().nonnegative(),
  tokensOut: z.number().int().nonnegative(),
  usedFreeBudget: z.boolean(),
  createdAt: z.string(),
});

export type Message = z.infer<typeof messageSchema>;

export const chatSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  pinned: z.boolean(),
  /** Bookmark ids attached to this chat; empty when it has none. */
  bookmarkIds: z.array(z.uuid()).default([]),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type Chat = z.infer<typeof chatSchema>;

export const chatWithDocumentsSchema = chatSchema.extend({
  documentIds: z.array(z.uuid()),
});

export type ChatWithDocuments = z.infer<typeof chatWithDocumentsSchema>;

export const chatListResponseSchema = z.object({
  chats: z.array(chatSchema),
});

export const chatMessagesResponseSchema = z.object({
  messages: z.array(messageSchema),
});

/* ------------------------------------------------------------------ */
/* Bookmarks                                                          */
/* ------------------------------------------------------------------ */

export const bookmarkNameSchema = z
  .string()
  .trim()
  .min(1, "Give the bookmark a name.")
  .max(LIMITS.BOOKMARK_NAME_MAX);

export const bookmarkDescriptionSchema = z
  .string()
  .trim()
  .max(LIMITS.BOOKMARK_DESCRIPTION_MAX)
  .optional()
  .default("");

export const bookmarkSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string(),
  position: z.number().int().nonnegative(),
  /** How many chats carry this bookmark. */
  count: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Bookmark = z.infer<typeof bookmarkSchema>;

export const bookmarkListResponseSchema = z.object({
  bookmarks: z.array(bookmarkSchema),
});
export type BookmarkListResponse = z.infer<typeof bookmarkListResponseSchema>;

export const createBookmarkSchema = z.object({
  name: bookmarkNameSchema,
  description: bookmarkDescriptionSchema,
  /** Attach the new bookmark to this chat after creating it. */
  chatId: z.uuid().optional(),
});
export type CreateBookmarkInput = z.input<typeof createBookmarkSchema>;
export type CreateBookmarkBody = z.output<typeof createBookmarkSchema>;

export const updateBookmarkSchema = z
  .object({
    name: bookmarkNameSchema.optional(),
    description: z.string().trim().max(LIMITS.BOOKMARK_DESCRIPTION_MAX).optional(),
    position: z.number().int().nonnegative().optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined ||
      value.description !== undefined ||
      value.position !== undefined,
    { message: "Provide at least one of name, description or position." },
  );
export type UpdateBookmarkInput = z.infer<typeof updateBookmarkSchema>;

export const setChatBookmarksSchema = z.object({
  bookmarkIds: z.array(z.uuid()).max(LIMITS.BOOKMARKS_PER_CHAT),
});
export type SetChatBookmarksInput = z.infer<typeof setChatBookmarksSchema>;

export const providerKeyBodySchema = z.object({
  provider: providerSchema,
  apiKey: z.string().trim().min(8).max(4096),
});

export type ProviderKeyBody = z.infer<typeof providerKeyBodySchema>;

export const providerKeyListResponseSchema = z.object({
  providers: z.array(
    z.object({
      provider: providerSchema,
      createdAt: z.string(),
    }),
  ),
});

export const providerKeyDeleteQuerySchema = z.object({
  provider: providerSchema.optional(),
});

export const usageResponseSchema = z.object({
  freeTokensUsed: z.number().int().nonnegative(),
  freeTokensCap: z.number().int().positive(),
  freeTokensRemaining: z.number().int().nonnegative(),
  hasOwnKey: z.boolean(),
  emailVerified: z.boolean(),
  freeTierEligible: z.boolean(),
  keyRequired: z.boolean(),
  // Phase 8 question-based quota. Optional so older clients keep working.
  freeQuestionsUsed: z.number().int().nonnegative().optional(),
  freeQuestionsRemaining: z.number().int().nonnegative().optional(),
  freeQuestionsCap: z.number().int().positive().optional(),
  hasByokKey: z.boolean().optional(),
  serverStatus: z.enum(["ok", "busy"]).optional(),
});

export type UsageResponse = z.infer<typeof usageResponseSchema>;

export {
  DEFAULT_MODELS,
  LIMITS,
  MAX_FILE_SIZE,
  MAX_PAGES,
  SESSION_TTL,
  type Limits,
} from "./limits.js";

export const HEALTH_PATH = "/health";
export const AUTH_BASE_PATH = "/api/auth";

import {
  ErrorCodeSchema,
  type ErrorCodeType,
  ContextaError,
  DocumentStatusSchema,
  type DocumentStatus,
  DocumentSchema,
  type Document,
  UploadResponseSchema,
  type UploadResponse,
  DocumentSummarySectionSchema,
  type DocumentSummarySection,
  DocumentSummarySchema,
  type DocumentSummary,
  SendMessageRequestSchema,
  type SendMessageRequest,
  SourceSchema,
  type Source,
  StreamEventDeltaSchema,
  type StreamEventDelta,
  StreamEventSourcesSchema,
  type StreamEventSources,
  StreamEventUsageSchema,
  type StreamEventUsage,
  StreamEventDoneSchema,
  type StreamEventDone,
  StreamEventErrorSchema,
  type StreamEventError,
  StreamEventSchema,
  type StreamEvent,
  UsageSchema,
  type Usage,
  PrivacyAckRequestSchema,
  type PrivacyAckRequest,
  PRIVACY_NOTICE_VERSION,
  PRIVACY_NOTICE_TEXT,
  LlmProviderSchema,
  type LlmProvider,
  LlmKeyRequestSchema,
  type LlmKeyRequest,
  LlmKeySchema,
  type LlmKey,
  LlmModelSuggestionSchema,
  type LlmModelSuggestion,
  VoiceKeyRequestSchema,
  type VoiceKeyRequest,
  VoiceKeyStatusSchema,
  type VoiceKeyStatus,
  VoiceUsageSchema,
  type VoiceUsage,
  VoiceTokenResponseSchema,
  type VoiceTokenResponse,
  VoiceUsageRecordRequestSchema,
  type VoiceUsageRecordRequest,
  TavilyKeyRequestSchema,
  type TavilyKeyRequest,
  TavilyKeyStatusSchema,
  type TavilyKeyStatus,
  WebSearchUsageSchema,
  type WebSearchUsage,
  API_ROUTES,
} from './schemas.js';

export {
  ErrorCodeSchema,
  type ErrorCodeType,
  ContextaError,
  DocumentStatusSchema,
  type DocumentStatus,
  DocumentSchema,
  type Document,
  UploadResponseSchema,
  type UploadResponse,
  DocumentSummarySectionSchema,
  type DocumentSummarySection,
  DocumentSummarySchema,
  type DocumentSummary,
  SendMessageRequestSchema,
  type SendMessageRequest,
  SourceSchema,
  type Source,
  StreamEventDeltaSchema,
  type StreamEventDelta,
  StreamEventSourcesSchema,
  type StreamEventSources,
  StreamEventUsageSchema,
  type StreamEventUsage,
  StreamEventDoneSchema,
  type StreamEventDone,
  StreamEventErrorSchema,
  type StreamEventError,
  StreamEventSchema,
  type StreamEvent,
  UsageSchema,
  type Usage,
  PrivacyAckRequestSchema,
  type PrivacyAckRequest,
  PRIVACY_NOTICE_VERSION,
  PRIVACY_NOTICE_TEXT,
  LlmProviderSchema,
  type LlmProvider,
  LlmKeyRequestSchema,
  type LlmKeyRequest,
  LlmKeySchema,
  type LlmKey,
  LlmModelSuggestionSchema,
  type LlmModelSuggestion,
  VoiceKeyRequestSchema,
  type VoiceKeyRequest,
  VoiceKeyStatusSchema,
  type VoiceKeyStatus,
  VoiceUsageSchema,
  type VoiceUsage,
  VoiceTokenResponseSchema,
  type VoiceTokenResponse,
  VoiceUsageRecordRequestSchema,
  type VoiceUsageRecordRequest,
  TavilyKeyRequestSchema,
  type TavilyKeyRequest,
  TavilyKeyStatusSchema,
  type TavilyKeyStatus,
  WebSearchUsageSchema,
  type WebSearchUsage,
  API_ROUTES,
};

export type Citation = MessageSource;
export const citationSchema = sourceSchema;
export const sendMessageBodySchema = SendMessageRequestSchema;
export type SendMessageBody = SendMessageRequest;

export const ErrorCode = Object.fromEntries(
  ERROR_CODES.map((code) => [code, code]),
) as { readonly [K in ErrorCode]: K };

