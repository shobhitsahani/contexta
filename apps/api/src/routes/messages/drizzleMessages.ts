import { and, desc, eq, inArray, or } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import {
  chats,
  chatDocuments,
  documentPages,
  documents,
  messages,
  providerKeys,
} from '../../db/schema.js';
import { decryptProviderKey, keyAad } from '../../services/keys.js';
import { getActiveLlmKey } from '../../services/llm/keyStore.js';
import { UsageService } from '../../services/usage.js';
import { getEnv } from '../../config/env.js';
import type { QuotaService } from '../../services/quota/index.js';
import { createDrizzleRetrievalDB, createDrizzleSummaryDB } from '../../services/retrieval/drizzleRetrieval.js';
import type { Embedder } from '../../services/embedding/embedder.js';
import type { VectorStore } from '../../services/vector/index.js';
import type {
  MessagesDB,
  KeysDB,
  DocumentsDB,
  MessagesDeps,
  MessageRow,
} from './handler.js';
import type { Citation } from '@contexta/shared';

export function createDrizzleMessagesDB(db: Db): MessagesDB {
  return {
    async getChat(chatId: string) {
      const rows = await db
        .select({
          id: chats.id,
          userId: chats.userId,
          title: chats.title,
          summary: chats.summary,
          summaryUptoMessageId: chats.summaryUptoMessageId,
        })
        .from(chats)
        .where(eq(chats.id, chatId))
        .limit(1);
      if (rows.length === 0) return null;
      return {
        id: rows[0].id,
        userId: rows[0].userId ?? '',
        title: rows[0].title,
        summary: rows[0].summary,
        summaryUptoMessageId: rows[0].summaryUptoMessageId,
      };
    },

    async getChatDocumentIds(chatId: string): Promise<string[]> {
      const rows = await db
        .select({ documentId: chatDocuments.documentId })
        .from(chatDocuments)
        .where(eq(chatDocuments.chatId, chatId));
      return rows.map((r) => r.documentId);
    },

    async getRecentMessages(chatId: string, limit: number): Promise<MessageRow[]> {
      const rows = await db
        .select({
          id: messages.id,
          chatId: messages.chatId,
          role: messages.role,
          kind: messages.kind,
          statusTag: messages.statusTag,
          parentMessageId: messages.parentMessageId,
          content: messages.content,
          sources: messages.sources,
          provider: messages.provider,
          model: messages.model,
          keySource: messages.keySource,
          countedAsQuestion: messages.countedAsQuestion,
          tokensIn: messages.tokensIn,
          tokensOut: messages.tokensOut,
          usedFreeBudget: messages.usedFreeBudget,
          createdAt: messages.createdAt,
        })
        .from(messages)
        .where(eq(messages.chatId, chatId))
        .orderBy(desc(messages.createdAt), desc(messages.id))
        .limit(limit);

      // Return in chronological order
      return rows.reverse().map((r) => ({
        id: r.id,
        chatId: r.chatId,
        role: r.role as 'user' | 'assistant',
        kind: r.kind,
        statusTag: r.statusTag,
        parentMessageId: r.parentMessageId,
        content: r.content,
        sources: (r.sources as Citation[]) ?? null,
        provider: r.provider,
        model: r.model,
        keySource: r.keySource,
        countedAsQuestion: r.countedAsQuestion,
        tokensIn: r.tokensIn,
        tokensOut: r.tokensOut,
        usedFreeBudget: r.usedFreeBudget,
        createdAt: r.createdAt,
      }));
    },

    async saveMessage(msg: Omit<MessageRow, 'createdAt'>): Promise<void> {
      await db.insert(messages).values({
        id: msg.id,
        chatId: msg.chatId,
        role: msg.role,
        kind: msg.kind ?? null,
        statusTag: msg.statusTag ?? null,
        parentMessageId: msg.parentMessageId ?? null,
        content: msg.content,
        sources: msg.sources,
        provider: msg.provider ?? null,
        model: msg.model ?? null,
        keySource: msg.keySource ?? null,
        countedAsQuestion: msg.countedAsQuestion ?? false,
        tokensIn: msg.tokensIn ?? 0,
        tokensOut: msg.tokensOut ?? 0,
        usedFreeBudget: msg.usedFreeBudget ?? false,
      });
    },

    async updateChatTitle(chatId: string, title: string): Promise<void> {
      await db
        .update(chats)
        .set({ title, updatedAt: new Date() })
        .where(eq(chats.id, chatId));
    },
  };
}

export function createDrizzleKeysDB(db: Db, masterKey: Buffer): KeysDB {
  return {
    async getUserLlmKey(userId: string) {
      const stored = await getActiveLlmKey(db, masterKey, userId);
      if (!stored) return null;
      return {
        provider: stored.provider,
        model: stored.model,
        apiKey: stored.apiKey,
        baseUrl: stored.baseUrl,
      };
    },

    async getUserProviderKey(userId: string, provider: string): Promise<string | null> {
      const rows = await db
        .select({
          ciphertext: providerKeys.ciphertext,
          iv: providerKeys.iv,
          authTag: providerKeys.authTag,
        })
        .from(providerKeys)
        .where(
          and(
            eq(providerKeys.userId, userId),
            eq(providerKeys.provider, provider),
          ),
        )
        .limit(1);

      if (rows.length === 0) return null;
      const row = rows[0];

      try {
        return decryptProviderKey(
          {
            ciphertext: row.ciphertext,
            iv: row.iv,
            authTag: row.authTag,
          },
          masterKey,
          keyAad(userId, provider),
        );
      } catch {
        return null;
      }
    },
  };
}

export function createDrizzleDocumentsDB(db: Db): DocumentsDB {
  return {
    async getDocumentsByIds(ids: string[], userId: string) {
      if (ids.length === 0) return [];

      const rows = await db
        .select({
          id: documents.id,
          name: documents.name,
        })
        .from(documents)
        .where(
          and(
            inArray(documents.id, ids),
            or(eq(documents.userId, userId), eq(documents.isDemo, true)),
          ),
        );

      return rows;
    },

    async getDocumentPages(ids: string[], userId: string) {
      if (ids.length === 0) return [];

      return db
        .select({
          documentId: documentPages.documentId,
          documentName: documents.name,
          page: documentPages.pageNumber,
          text: documentPages.text,
        })
        .from(documentPages)
        .innerJoin(documents, eq(documents.id, documentPages.documentId))
        .where(
          and(
            inArray(documentPages.documentId, ids),
            or(eq(documents.userId, userId), eq(documents.isDemo, true)),
          ),
        )
        .orderBy(documentPages.documentId, documentPages.pageNumber);
    },
  };
}

export interface DrizzleMessagesDepsOptions {
  db: Db;
  masterKey: Buffer;
  embedder: Embedder;
  vectorStore?: VectorStore | null;
  freeTokensCap?: number;
  quota?: QuotaService;
  onAnswerComplete?: MessagesDeps['onAnswerComplete'];
}

export function createDrizzleMessagesDeps(opts: DrizzleMessagesDepsOptions): MessagesDeps {
  const cap = opts.freeTokensCap ?? getEnv().FREE_TOKEN_CAP;
  const usageService = new UsageService(opts.db, { freeTokensCap: cap });
  return {
    embedder: opts.embedder,
    retrievalDB: createDrizzleRetrievalDB(opts.db, { vectorStore: opts.vectorStore }),
    summaryDB: createDrizzleSummaryDB(opts.db),
    messagesDB: createDrizzleMessagesDB(opts.db),
    usageDB: {
      async getFreeTokensUsed(userId: string) {
        return usageService.getFreeTokensUsed(userId);
      },
      async addFreeTokensUsed(userId: string, tokens: number) {
        await usageService.addFreeTokensUsed(userId, tokens);
      },
    },
    keysDB: createDrizzleKeysDB(opts.db, opts.masterKey),
    documentsDB: createDrizzleDocumentsDB(opts.db),
    quota: opts.quota,
    onAnswerComplete: opts.onAnswerComplete,
  };
}
