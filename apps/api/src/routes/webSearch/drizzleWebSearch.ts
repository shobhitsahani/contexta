import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import {
  chatDocuments,
  chats,
  chunks,
  documentPages,
  messages,
} from '../../db/schema.js';
import type { WebSource } from '@contexta/shared';

export interface WebSearchMessageRow {
  id: string;
  chatId: string;
  role: string;
  kind: string | null;
  statusTag: string | null;
  parentMessageId: string | null;
  content: string;
  sources: WebSource[] | null;
  provider: string | null;
  model: string | null;
  keySource: string | null;
  createdAt: Date;
}

export interface WebSearchChatRow {
  id: string;
  userId: string | null;
  title: string;
}

export interface SaveWebAnswerInput {
  id: string;
  chatId: string;
  content: string;
  sources: WebSource[];
  parentMessageId: string;
  provider: string;
  model: string;
  keySource: 'server' | 'byok';
  tokensIn: number;
  tokensOut: number;
}

export interface WebSearchDB {
  getMessageWithChat(
    messageId: string,
  ): Promise<{ message: WebSearchMessageRow; chat: WebSearchChatRow } | null>;
  getMessage(messageId: string): Promise<WebSearchMessageRow | null>;
  findWebAnswer(questionId: string): Promise<WebSearchMessageRow | null>;
  findQuestionFor(message: WebSearchMessageRow): Promise<WebSearchMessageRow | null>;
  getRecentMessages(
    chatId: string,
    before: Date,
    limit: number,
  ): Promise<WebSearchMessageRow[]>;
  getDocumentTexts(chatId: string): Promise<string[]>;
  saveWebAnswer(input: SaveWebAnswerInput): Promise<void>;
  getChat?(chatId: string): Promise<WebSearchChatRow | null>;
  getLatestRecentMessages?(chatId: string, limit: number): Promise<WebSearchMessageRow[]>;
  saveUserMessage?(input: { id: string; chatId: string; content: string }): Promise<void>;
  updateChatTitleIfDefault?(chatId: string, title: string): Promise<void>;
}

function toRow(row: typeof messages.$inferSelect): WebSearchMessageRow {
  return {
    id: row.id,
    chatId: row.chatId,
    role: row.role,
    kind: row.kind,
    statusTag: row.statusTag,
    parentMessageId: row.parentMessageId,
    content: row.content,
    sources: (row.sources as WebSource[] | null) ?? null,
    provider: row.provider,
    model: row.model,
    keySource: row.keySource,
    createdAt: row.createdAt,
  };
}

export function createDrizzleWebSearchDB(db: Db): WebSearchDB {
  return {
    async getMessageWithChat(messageId) {
      const rows = await db
        .select({ message: messages, chat: chats })
        .from(messages)
        .innerJoin(chats, eq(chats.id, messages.chatId))
        .where(eq(messages.id, messageId))
        .limit(1);
      const row = rows[0];
      if (!row) return null;
      return {
        message: toRow(row.message),
        chat: {
          id: row.chat.id,
          userId: row.chat.userId,
          title: row.chat.title,
        },
      };
    },

    async getMessage(messageId) {
      const rows = await db
        .select()
        .from(messages)
        .where(eq(messages.id, messageId))
        .limit(1);
      return rows[0] ? toRow(rows[0]) : null;
    },

    async findWebAnswer(questionId) {
      const rows = await db
        .select()
        .from(messages)
        .where(
          and(
            eq(messages.parentMessageId, questionId),
            eq(messages.kind, 'web_answer'),
          ),
        )
        .orderBy(desc(messages.createdAt))
        .limit(1);
      return rows[0] ? toRow(rows[0]) : null;
    },

    async findQuestionFor(message) {
      if (message.parentMessageId) {
        const parentRows = await db
          .select()
          .from(messages)
          .where(eq(messages.id, message.parentMessageId))
          .limit(1);
        if (parentRows[0] && parentRows[0].role === 'user') {
          return toRow(parentRows[0]);
        }
      }
      // Fallback: the closest earlier user message in the same chat.
      const rows = await db
        .select()
        .from(messages)
        .where(
          and(
            eq(messages.chatId, message.chatId),
            eq(messages.role, 'user'),
          ),
        )
        .orderBy(asc(messages.createdAt))
        .limit(200);
      const candidates = rows
        .filter((row) => row.createdAt <= message.createdAt)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return candidates[0] ? toRow(candidates[0]) : null;
    },

    async getRecentMessages(chatId, before, limit) {
      const rows = await db
        .select()
        .from(messages)
        .where(eq(messages.chatId, chatId))
        .orderBy(desc(messages.createdAt))
        .limit(limit + 8);
      return rows
        .filter((row) => row.createdAt < before)
        .slice(0, limit)
        .reverse()
        .map(toRow);
    },

    async getDocumentTexts(chatId) {
      const ids = await db
        .select({ documentId: chatDocuments.documentId })
        .from(chatDocuments)
        .where(eq(chatDocuments.chatId, chatId));
      if (ids.length === 0) return [];
      const docIds = ids.map((row) => row.documentId);
      const pageRows = await db
        .select({ text: documentPages.text })
        .from(documentPages)
        .where(inArray(documentPages.documentId, docIds))
        .limit(80);
      if (pageRows.length > 0) {
        return pageRows.map((row) => row.text);
      }
      // Fallback for older documents ingested before document_pages;
      // PGlite dev skips the pgvector `chunks` table.
      try {
        const rows = await db
          .select({ content: chunks.content })
          .from(chunks)
          .where(inArray(chunks.documentId, docIds))
          .limit(80);
        return rows.map((row) => row.content);
      } catch {
        return [];
      }
    },

    async saveWebAnswer(input) {
      await db.insert(messages).values({
        id: input.id,
        chatId: input.chatId,
        role: 'assistant',
        kind: 'web_answer',
        parentMessageId: input.parentMessageId,
        content: input.content,
        sources: input.sources,
        provider: input.provider,
        model: input.model,
        keySource: input.keySource,
        countedAsQuestion: true,
        tokensIn: input.tokensIn,
        tokensOut: input.tokensOut,
        usedFreeBudget: input.keySource === 'server',
      });
    },

    async getChat(chatId) {
      const rows = await db
        .select({
          id: chats.id,
          userId: chats.userId,
          title: chats.title,
        })
        .from(chats)
        .where(eq(chats.id, chatId))
        .limit(1);
      return rows[0] ?? null;
    },

    async getLatestRecentMessages(chatId, limit) {
      const rows = await db
        .select()
        .from(messages)
        .where(eq(messages.chatId, chatId))
        .orderBy(desc(messages.createdAt), desc(messages.id))
        .limit(limit);
      return rows.reverse().map(toRow);
    },

    async saveUserMessage(input) {
      await db.insert(messages).values({
        id: input.id,
        chatId: input.chatId,
        role: 'user',
        kind: 'question',
        content: input.content,
        sources: null,
        countedAsQuestion: false,
        tokensIn: Math.ceil(input.content.length / 4),
        tokensOut: 0,
        usedFreeBudget: false,
      });
    },

    async updateChatTitleIfDefault(chatId, title) {
      await db
        .update(chats)
        .set({ title, updatedAt: new Date() })
        .where(and(eq(chats.id, chatId), eq(chats.title, 'New chat')));
    },
  };
}
