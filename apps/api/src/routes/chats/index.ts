import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  lt,
  ne,
  or,
} from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import {
  createChatSchema,
  setChatBookmarksSchema,
  updateChatSchema,
  LIMITS,
  type MessageSource,
} from '@contexta/shared';
import type { Db } from '../../db/client.js';
import {
  bookmarks,
  chatBookmarks,
  chatDocuments,
  chats,
  documents,
  messages,
} from '../../db/schema.js';
import { AppError, asyncHandler } from '../../lib/errors.js';
import { parseOrThrow } from '../../lib/validate.js';
import { getRequestUser } from '../../middleware/auth.js';
import { getChatBookmarkIds } from '../bookmarks/index.js';
import type { QuotaService } from '../../services/quota/index.js';
import { getStorageService, type StorageService } from '../../services/storage.js';
import { v4 as uuid } from 'uuid';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const listQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

const documentIdsSchema = z.object({
  documentIds: z.array(z.uuid()).min(1).max(20),
});

function parseChatId(value: string | string[] | undefined): string {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw AppError.notFound('Chat not found.');
  }
  return value;
}

function toChatResponse(chat: typeof chats.$inferSelect) {
  return {
    id: chat.id,
    title: chat.title,
    pinned: chat.pinned,
    pinnedAt: chat.pinnedAt?.toISOString() ?? null,
    createdAt: chat.createdAt.toISOString(),
    updatedAt: chat.updatedAt.toISOString(),
  };
}

function encodeCursor(chat: typeof chats.$inferSelect): string {
  return Buffer.from(
    JSON.stringify({ updatedAt: chat.updatedAt.toISOString(), id: chat.id }),
  ).toString('base64url');
}

function decodeCursor(value: string): { updatedAt: Date; id: string } | null {
  try {
    const parsed = JSON.parse(
      Buffer.from(value, 'base64url').toString('utf8'),
    ) as { updatedAt?: string; id?: string };
    if (!parsed.updatedAt || !parsed.id) return null;
    const updatedAt = new Date(parsed.updatedAt);
    if (Number.isNaN(updatedAt.getTime())) return null;
    return { updatedAt, id: parsed.id };
  } catch {
    return null;
  }
}

async function getOwnedChat(db: Db, chatId: string, userId: string) {
  const rows = await db
    .select()
    .from(chats)
    .where(and(eq(chats.id, chatId), eq(chats.userId, userId)))
    .limit(1);
  const chat = rows[0];
  if (!chat) {
    throw AppError.notFound('Chat not found.');
  }
  return chat;
}

async function getChatDocumentIds(db: Db, chatId: string): Promise<string[]> {
  const rows = await db
    .select({ documentId: chatDocuments.documentId })
    .from(chatDocuments)
    .where(eq(chatDocuments.chatId, chatId));
  return rows.map((row) => row.documentId);
}

async function deleteChatAndFiles(options: {
  db: Db;
  storage: StorageService;
  chatId: string;
  userId: string;
}): Promise<void> {
  const { db, storage, chatId, userId } = options;
  const linked = await db
    .select({ id: documents.id, storageKey: documents.storageKey })
    .from(documents)
    .innerJoin(chatDocuments, eq(chatDocuments.documentId, documents.id))
    .where(and(eq(chatDocuments.chatId, chatId), eq(documents.userId, userId)));

  const documentIds = linked.map((row) => row.id);
  let deletableIds: string[] = [];
  if (documentIds.length > 0) {
    const shared = await db
      .select({ documentId: chatDocuments.documentId })
      .from(chatDocuments)
      .where(
        and(
          inArray(chatDocuments.documentId, documentIds),
          ne(chatDocuments.chatId, chatId),
        ),
      );
    const sharedIds = new Set(shared.map((row) => row.documentId));
    deletableIds = documentIds.filter((id) => !sharedIds.has(id));
  }

  await db.transaction(async (tx) => {
    if (deletableIds.length > 0) {
      await tx
        .delete(documents)
        .where(
          and(
            inArray(documents.id, deletableIds),
            eq(documents.userId, userId),
          ),
        );
    }
    await tx.delete(chats).where(and(eq(chats.id, chatId), eq(chats.userId, userId)));
  });

  const deletable = new Set(deletableIds);
  for (const row of linked) {
    if (!deletable.has(row.id)) continue;
    await storage.delete(row.storageKey).catch(() => undefined);
  }
}

export interface ChatsRouterDependencies {
  db: Db;
  quota?: QuotaService;
  storage?: StorageService;
}

export function createChatsRouter({
  db,
  quota,
  storage = getStorageService(),
}: ChatsRouterDependencies): Router {
  const router = Router();

  // POST /chats
  router.post(
    '/',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const body = parseOrThrow(createChatSchema, req.body ?? {});
      const documentIds = [...new Set(body.documentIds)];
      const chat = await db.transaction(async (tx) => {
        if (documentIds.length > 0) {
          const ownedDocuments = await tx
            .select({ id: documents.id, status: documents.status })
            .from(documents)
            .where(
              and(
                inArray(documents.id, documentIds),
                eq(documents.userId, user.id),
              ),
            );
          if (ownedDocuments.length !== documentIds.length) {
            throw AppError.notFound(
              'One or more documents were not found.',
            );
          }
          if (ownedDocuments.some((document) => document.status !== 'ready')) {
            throw AppError.conflict(
              'DOCUMENT_NOT_READY',
              'One or more documents are still processing.',
            );
          }
        }
        const inserted = await tx
          .insert(chats)
          .values({
            userId: user.id,
            title: body.title ?? 'New chat',
          })
          .returning();
        const created = inserted[0];
        if (!created) {
          throw AppError.internal();
        }
        if (documentIds.length > 0) {
          await tx.insert(chatDocuments).values(
            documentIds.map((documentId) => ({
              chatId: created.id,
              documentId,
            })),
          );
        }
        return created;
      });
      res.status(201).json({
        ...toChatResponse(chat),
        documentIds,
        bookmarkIds: [],
      });
    }),
  );

  // GET /chats — pinned first, then updated_at desc. Cursor pagination.
  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const query = parseOrThrow(listQuerySchema, req.query ?? {});
      const cursor = query.cursor ? decodeCursor(query.cursor) : null;

      const filters = [eq(chats.userId, user.id)];
      if (query.q) filters.push(ilike(chats.title, `%${query.q}%`));
      if (cursor) {
        const cursorFilter = or(
          lt(chats.updatedAt, cursor.updatedAt),
          and(eq(chats.updatedAt, cursor.updatedAt), lt(chats.id, cursor.id)),
        );
        if (cursorFilter) filters.push(cursorFilter);
      }
      // Pinned chats are returned on the first page only.
      if (cursor) filters.push(eq(chats.pinned, false));

      const rows = await db
        .select()
        .from(chats)
        .where(and(...filters))
        .orderBy(desc(chats.pinned), desc(chats.pinnedAt), desc(chats.updatedAt), desc(chats.id))
        .limit(query.limit + 1);

      const hasMore = rows.length > query.limit;
      const page = hasMore ? rows.slice(0, query.limit) : rows;
      const ids = page.map((chat) => chat.id);
      const links = ids.length
        ? await db
            .select({
              chatId: chatDocuments.chatId,
              documentId: chatDocuments.documentId,
            })
            .from(chatDocuments)
            .where(inArray(chatDocuments.chatId, ids))
        : [];
      const documentIdsByChat = new Map<string, string[]>();
      for (const link of links) {
        const list = documentIdsByChat.get(link.chatId) ?? [];
        list.push(link.documentId);
        documentIdsByChat.set(link.chatId, list);
      }

      const bookmarkLinks = ids.length
        ? await db
            .select({
              chatId: chatBookmarks.chatId,
              bookmarkId: chatBookmarks.bookmarkId,
            })
            .from(chatBookmarks)
            .where(inArray(chatBookmarks.chatId, ids))
        : [];
      const bookmarkIdsByChat = new Map<string, string[]>();
      for (const link of bookmarkLinks) {
        const list = bookmarkIdsByChat.get(link.chatId) ?? [];
        list.push(link.bookmarkId);
        bookmarkIdsByChat.set(link.chatId, list);
      }

      const last = page[page.length - 1];
      res.json({
        chats: page.map((chat) => ({
          ...toChatResponse(chat),
          documentIds: documentIdsByChat.get(chat.id) ?? [],
          bookmarkIds: bookmarkIdsByChat.get(chat.id) ?? [],
        })),
        nextCursor: hasMore && last ? encodeCursor(last) : null,
      });
    }),
  );

  // GET /chats/:id
  router.get(
    '/:id',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const chatId = parseChatId(req.params.id);
      const chat = await getOwnedChat(db, chatId, user.id);
      const documentIds = await getChatDocumentIds(db, chatId);
      const documentRows = documentIds.length
        ? await db
            .select({
              id: documents.id,
              name: documents.name,
              status: documents.status,
              error: documents.error,
              pageCount: documents.pageCount,
              sizeBytes: documents.sizeBytes,
            })
            .from(documents)
            .where(and(inArray(documents.id, documentIds), eq(documents.userId, user.id)))
        : [];
      res.json({
        ...toChatResponse(chat),
        documentIds,
        bookmarkIds: await getChatBookmarkIds(db, chatId),
        documents: documentRows,
      });
    }),
  );

  // GET /chats/:id/documents — documents linked to this chat, with status
  router.get(
    '/:id/documents',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const chatId = parseChatId(req.params.id);
      await getOwnedChat(db, chatId, user.id);
      const documentIds = await getChatDocumentIds(db, chatId);
      const rows = documentIds.length
        ? await db
            .select({
              id: documents.id,
              name: documents.name,
              status: documents.status,
              errorCode: documents.errorCode,
              error: documents.error,
              pageCount: documents.pageCount,
              tokenEstimate: documents.tokenEstimate,
              sizeBytes: documents.sizeBytes,
            })
            .from(documents)
            .where(and(inArray(documents.id, documentIds), eq(documents.userId, user.id)))
        : [];
      res.json({ documents: rows });
    }),
  );

  // PATCH /chats/:id — rename and/or pin
  router.patch(
    '/:id',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const chatId = parseChatId(req.params.id);
      const body = parseOrThrow(updateChatSchema, req.body ?? {});
      const updates: Partial<typeof chats.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (body.title !== undefined) updates.title = body.title;
      if (body.pinned !== undefined) {
        updates.pinned = body.pinned;
        updates.pinnedAt = body.pinned ? new Date() : null;
      }
      const rows = await db
        .update(chats)
        .set(updates)
        .where(and(eq(chats.id, chatId), eq(chats.userId, user.id)))
        .returning();
      const chat = rows[0];
      if (!chat) {
        throw AppError.notFound('Chat not found.');
      }
      res.json({
        ...toChatResponse(chat),
        bookmarkIds: await getChatBookmarkIds(db, chatId),
      });
    }),
  );

  // PUT /chats/:id/bookmarks — replace the bookmark ids attached to this chat.
  router.put(
    '/:id/bookmarks',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const chatId = parseChatId(req.params.id);
      await getOwnedChat(db, chatId, user.id);
      const body = parseOrThrow(setChatBookmarksSchema, req.body ?? {});
      const bookmarkIds = [...new Set(body.bookmarkIds)];

      if (bookmarkIds.length > 0) {
        const owned = await db
          .select({ id: bookmarks.id })
          .from(bookmarks)
          .where(
            and(
              inArray(bookmarks.id, bookmarkIds),
              eq(bookmarks.userId, user.id),
            ),
          );
        if (owned.length !== bookmarkIds.length) {
          throw AppError.notFound('One or more bookmarks were not found.');
        }
      }

      await db.transaction(async (tx) => {
        await tx.delete(chatBookmarks).where(eq(chatBookmarks.chatId, chatId));
        if (bookmarkIds.length > 0) {
          await tx.insert(chatBookmarks).values(
            bookmarkIds.map((bookmarkId) => ({ chatId, bookmarkId })),
          );
        }
      });

      res.json({ bookmarkIds });
    }),
  );

  // DELETE /chats/:id — idempotent, removes unshared documents and files.
  router.delete(
    '/:id',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const chatId = parseChatId(req.params.id);
      const rows = await db
        .select({ id: chats.id, userId: chats.userId })
        .from(chats)
        .where(eq(chats.id, chatId))
        .limit(1);
      const chat = rows[0];
      if (!chat) {
        // Idempotent DELETE: repeating a delete of an owned chat is a no-op.
        res.status(204).send();
        return;
      }
      if (chat.userId !== user.id) {
        // A chat id that does not belong to the caller is indistinguishable
        // from a missing chat. Never delete another user's documents.
        throw AppError.notFound('Chat not found.');
      }
      await deleteChatAndFiles({ db, storage, chatId, userId: user.id });
      res.status(204).send();
    }),
  );

  // POST /chats/:id/documents — add existing ready documents.
  router.post(
    '/:id/documents',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const chatId = parseChatId(req.params.id);
      await getOwnedChat(db, chatId, user.id);
      const body = parseOrThrow(documentIdsSchema, req.body ?? {});
      const documentIds = [...new Set(body.documentIds)];

      const current = await getChatDocumentIds(db, chatId);
      const max = quota && (await quota.hasByokKey(user.id))
        ? LIMITS.MAX_DOCS_PER_CHAT_BYOK
        : LIMITS.MAX_DOCS_PER_CHAT_FREE;
      const additions = documentIds.filter((id) => !current.includes(id));
      if (current.length + additions.length > max) {
        throw AppError.conflict(
          'DOC_LIMIT_REACHED',
          `This chat can hold ${max} documents.`,
        );
      }

      const owned = await db
        .select({ id: documents.id, name: documents.name, status: documents.status })
        .from(documents)
        .where(
          and(
            inArray(documents.id, additions),
            eq(documents.userId, user.id),
          ),
        );
      if (owned.length !== additions.length) {
        throw AppError.notFound('One or more documents were not found.');
      }
      if (owned.some((document) => document.status !== 'ready')) {
        throw AppError.conflict(
          'DOCUMENT_NOT_READY',
          'One or more documents are still processing.',
        );
      }

      if (additions.length > 0) {
        await db.insert(chatDocuments).values(
          additions.map((documentId) => ({ chatId, documentId })),
        );
        const names = owned.map((document) => document.name).join(', ');
        await db.insert(messages).values({
          id: uuid(),
          chatId,
          role: 'assistant',
          kind: 'notice',
          content: `Document${owned.length > 1 ? 's' : ''} added: ${names}`,
        });
        await db
          .update(chats)
          .set({ updatedAt: new Date() })
          .where(eq(chats.id, chatId));
      }

      res.json({ documentIds: [...current, ...additions] });
    }),
  );

  // DELETE /chats/:id/documents/:documentId — remove a document from the chat.
  router.delete(
    '/:id/documents/:documentId',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const chatId = parseChatId(req.params.id);
      const documentId = parseChatId(req.params.documentId);
      await getOwnedChat(db, chatId, user.id);
      const rows = await db
        .select({ name: documents.name })
        .from(documents)
        .where(and(eq(documents.id, documentId), eq(documents.userId, user.id)))
        .limit(1);
      await db
        .delete(chatDocuments)
        .where(
          and(
            eq(chatDocuments.chatId, chatId),
            eq(chatDocuments.documentId, documentId),
          ),
        );
      await db.insert(messages).values({
        id: uuid(),
        chatId,
        role: 'assistant',
        kind: 'notice',
        content: `Document removed: ${rows[0]?.name ?? 'document'}`,
      });
      await db
        .update(chats)
        .set({ updatedAt: new Date() })
        .where(eq(chats.id, chatId));
      res.status(204).send();
    }),
  );

  // GET /chats/:id/messages — ascending history
  router.get(
    '/:id/messages',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const chatId = parseChatId(req.params.id);
      await getOwnedChat(db, chatId, user.id);
      const rows = await db
        .select()
        .from(messages)
        .where(eq(messages.chatId, chatId))
        .orderBy(asc(messages.createdAt), asc(messages.id));
      res.json({
        messages: rows.map((message) => {
          const isWebAnswer = message.kind === 'web_answer';
          return {
            id: message.id,
            chatId: message.chatId,
            role: message.role as 'user' | 'assistant',
            kind: message.kind,
            statusTag: message.statusTag,
            parentMessageId: message.parentMessageId,
            content: message.content,
            sources: isWebAnswer
              ? []
              : ((message.sources ?? []) as MessageSource[]),
            webSources: isWebAnswer ? (message.sources ?? []) : [],
            tokensIn: message.tokensIn ?? 0,
            tokensOut: message.tokensOut ?? 0,
            usedFreeBudget: message.usedFreeBudget ?? false,
            createdAt: message.createdAt.toISOString(),
          };
        }),
      });
    }),
  );

  return router;
}
