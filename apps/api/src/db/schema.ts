import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  vector,
  index,
  primaryKey,
  jsonb,
  customType,
  uniqueIndex,
  date,
  bigint,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

export const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

/* ------------------------------------------------------------------ */
/* Auth tables (Better Auth compatible)                               */
/* ------------------------------------------------------------------ */

export const users = pgTable("user", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name"),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  privacyConsentAt: timestamp("privacy_consent_at", { withTimezone: true }),
  privacyVersion: text("privacy_version"),
  /** Question-based free tier (plan A5). Token budget lives in `usage`. */
  freeQuestionsUsed: integer("free_questions_used").default(0).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const sessions = pgTable("session", {
  id: text("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const accounts = pgTable("account", {
  id: text("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const verifications = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/* ------------------------------------------------------------------ */
/* Ingestion & Documents                                              */
/* ------------------------------------------------------------------ */

export const documents = pgTable("documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  mime: text("mime").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  storageKey: text("storage_key").notNull(),
  status: text("status").notNull().default("queued"), // 'uploaded'|'processing'|'ready'|'failed' (legacy: queued/parsing/embedding)
  error: text("error"),
  errorCode: text("error_code"),
  pageCount: integer("page_count"),
  extractionMethod: text("extraction_method"), // 'text'|'vision'|'ocr'|null
  tokenEstimate: integer("token_estimate"),
  isDemo: boolean("is_demo").default(false).notNull(),
  summaryStatus: text("summary_status").notNull().default("pending"), // 'pending'|'ready'|'failed'|'skipped'
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const chunks = pgTable(
  "chunks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    userId: uuid("user_id"),
    chunkIndex: integer("chunk_index").notNull(),
    page: integer("page").notNull().default(1),
    content: text("content").notNull(),
    tokenCount: integer("token_count").notNull(),
    embedding: vector("embedding", { dimensions: 768 }),
  },
  (table) => [
    index("chunks_doc_idx").on(table.documentId),
    index("chunks_user_id_idx").on(table.userId),
    index("chunks_embedding_hnsw_idx").using(
      "hnsw",
      table.embedding.op("vector_cosine_ops"),
    ),
  ],
);

export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    attempts: integer("attempts").default(0).notNull(),
    status: text("status").default("queued").notNull(), // 'queued'|'processing'|'done'|'failed'
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    lastError: text("last_error"),
    runAt: timestamp("run_at", { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("jobs_status_run_at_idx").on(table.status, table.runAt),
    index("jobs_doc_idx").on(table.documentId),
  ],
);

export const documentSummaries = pgTable(
  "document_summaries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    level: integer("level").notNull(), // 0 = whole doc, 1 = section
    ordinal: integer("ordinal").notNull().default(0),
    title: text("title").notNull(),
    pageStart: integer("page_start"),
    pageEnd: integer("page_end"),
    text: text("text").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("doc_summaries_doc_idx").on(table.documentId),
  ],
);

/* ------------------------------------------------------------------ */
/* Chats & Messages                                                  */
/* ------------------------------------------------------------------ */

export const chats = pgTable(
  "chats",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    pinned: boolean("pinned").default(false).notNull(),
    pinnedAt: timestamp("pinned_at", { withTimezone: true }),
    summary: text("summary"),
    summaryUptoMessageId: uuid("summary_upto_message_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("chats_user_id_idx").on(table.userId),
  ],
);

export const chatDocuments = pgTable(
  "chat_documents",
  {
    chatId: uuid("chat_id")
      .notNull()
      .references(() => chats.id, { onDelete: "cascade" }),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.chatId, table.documentId] }),
  ],
);

/** LibreChat-style bookmarks: user-named tags with an optional description. */
export const bookmarks = pgTable(
  "bookmarks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").default("").notNull(),
    position: integer("position").default(0).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("bookmarks_user_name_idx").on(table.userId, table.name),
    index("bookmarks_user_position_idx").on(table.userId, table.position),
  ],
);

/** A chat can carry several bookmarks; one bookmark tags many chats. */
export const chatBookmarks = pgTable(
  "chat_bookmarks",
  {
    chatId: uuid("chat_id")
      .notNull()
      .references(() => chats.id, { onDelete: "cascade" }),
    bookmarkId: uuid("bookmark_id")
      .notNull()
      .references(() => bookmarks.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.chatId, table.bookmarkId] }),
    index("chat_bookmarks_bookmark_idx").on(table.bookmarkId),
  ],
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    chatId: uuid("chat_id")
      .notNull()
      .references(() => chats.id, { onDelete: "cascade" }),
    role: text("role").notNull(), // 'user'|'assistant'
    /** question | doc_answer | not_in_doc | web_answer | notice */
    kind: text("kind"),
    /** ANSWERED | PARTIAL | NOT_IN_DOC */
    statusTag: text("status_tag"),
    /** A web answer points at the question it answers. */
    parentMessageId: uuid("parent_message_id").references(
      (): AnyPgColumn => messages.id,
      { onDelete: "set null" },
    ),
    content: text("content").notNull(),
    sources: jsonb("sources"),
    provider: text("provider"),
    model: text("model"),
    keySource: text("key_source"), // 'server'|'byok'|'demo'
    countedAsQuestion: boolean("counted_as_question").default(false).notNull(),
    promptVersion: text("prompt_version"),
    tokensIn: integer("tokens_in"),
    tokensOut: integer("tokens_out"),
    usedFreeBudget: boolean("used_free_budget").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("messages_chat_id_idx").on(table.chatId),
  ],
);

/* ------------------------------------------------------------------ */
/* Provider keys & Usage                                              */
/* ------------------------------------------------------------------ */

export const providerKeys = pgTable(
  "provider_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    ciphertext: bytea("ciphertext").notNull(),
    iv: bytea("iv").notNull(),
    authTag: bytea("auth_tag").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("provider_keys_user_provider_idx").on(
      table.userId,
      table.provider,
    ),
  ],
);

export const usage = pgTable("usage", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  freeTokensUsed: integer("free_tokens_used").default(0).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Append-only log of billable/quotable work.
 *
 * The `usage` table above answers "how much of this user's free budget is
 * spent"; this table answers "what happened, when, with which provider".
 * Phase 8 needs it for the daily global cap and for usage reports.
 */
export const usageEvents = pgTable(
  "usage_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    anonId: text("anon_id"),
    kind: text("kind").notNull(), // 'question'|'web_search'|'summary'|'ingest_vision'
    provider: text("provider"),
    model: text("model"),
    tokensIn: integer("tokens_in"),
    tokensOut: integer("tokens_out"),
    keySource: text("key_source"), // 'server'|'byok'|'demo'
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("usage_events_user_created_idx").on(table.userId, table.createdAt),
    index("usage_events_kind_created_idx").on(table.kind, table.createdAt),
  ],
);

/**
 * Server-key spend per calendar day, for the global cap.
 * `day` is an ISO date (YYYY-MM-DD) in the provider's reset timezone.
 */
export const globalUsageDaily = pgTable("global_usage_daily", {
  day: date("day", { mode: "string" }).primaryKey(),
  questions: integer("questions").default(0).notNull(),
  tokens: bigint("tokens", { mode: "number" }).default(0).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/* ------------------------------------------------------------------ */
/* Full-context ingestion (plan phases 4-6)                           */
/* ------------------------------------------------------------------ */

/**
 * One row per extracted page. Full-context chat reads these rows directly;
 * the original file is never parsed again after ingestion.
 */
export const documentPages = pgTable(
  "document_pages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    pageNumber: integer("page_number").notNull(),
    text: text("text").notNull(),
    tokenEstimate: integer("token_estimate").notNull().default(0),
  },
  (table) => [
    uniqueIndex("document_pages_doc_page_idx").on(
      table.documentId,
      table.pageNumber,
    ),
  ],
);

/**
 * Bring-your-own-key storage. Exactly one active key per user in v1.
 * The key itself is AES-256-GCM encrypted; `keyLast4` is the only part the
 * client ever sees after saving.
 */
export const llmKeys = pgTable(
  "llm_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(), // gemini|openai|anthropic|openai_compatible
    baseUrl: text("base_url"),
    model: text("model").notNull(),
    keyCiphertext: bytea("key_ciphertext").notNull(),
    keyIv: bytea("key_iv").notNull(),
    keyTag: bytea("key_tag").notNull(),
    keyLast4: text("key_last4").notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("llm_keys_user_provider_idx").on(table.userId, table.provider),
  ],
);

export type DocumentPageRow = typeof documentPages.$inferSelect;
export type LlmKeyRow = typeof llmKeys.$inferSelect;

export type DocumentRow = typeof documents.$inferSelect;
export type InsertDocumentRow = typeof documents.$inferInsert;
export type ChunkRow = typeof chunks.$inferSelect;
export type InsertChunkRow = typeof chunks.$inferInsert;
export type JobRow = typeof jobs.$inferSelect;
export type InsertJobRow = typeof jobs.$inferInsert;
export type DocumentSummaryRow = typeof documentSummaries.$inferSelect;
export type InsertDocumentSummaryRow = typeof documentSummaries.$inferInsert;
