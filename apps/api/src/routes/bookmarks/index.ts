import { and, asc, count, eq, sql } from 'drizzle-orm';
import { Router } from 'express';
import {
  createBookmarkSchema,
  LIMITS,
  updateBookmarkSchema,
} from '@contexta/shared';
import type { Db } from '../../db/client.js';
import { bookmarks, chatBookmarks, chats } from '../../db/schema.js';
import { AppError, asyncHandler } from '../../lib/errors.js';
import { parseOrThrow } from '../../lib/validate.js';
import { getRequestUser } from '../../middleware/auth.js';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parseBookmarkId(value: string | string[] | undefined): string {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw AppError.notFound('Bookmark not found.');
  }
  return value;
}

function parseChatId(value: string | string[] | undefined): string {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw AppError.notFound('Chat not found.');
  }
  return value;
}

type BookmarkRow = typeof bookmarks.$inferSelect;

function toBookmarkResponse(bookmark: BookmarkRow, bookmarkCount: number) {
  return {
    id: bookmark.id,
    name: bookmark.name,
    description: bookmark.description,
    position: bookmark.position,
    count: bookmarkCount,
    createdAt: bookmark.createdAt.toISOString(),
    updatedAt: bookmark.updatedAt.toISOString(),
  };
}

async function getOwnedBookmark(
  db: Db,
  bookmarkId: string,
  userId: string,
): Promise<BookmarkRow> {
  const rows = await db
    .select()
    .from(bookmarks)
    .where(and(eq(bookmarks.id, bookmarkId), eq(bookmarks.userId, userId)))
    .limit(1);
  const bookmark = rows[0];
  if (!bookmark) {
    throw AppError.notFound('Bookmark not found.');
  }
  return bookmark;
}

async function countChatsForBookmark(db: Db, bookmarkId: string): Promise<number> {
  const rows = await db
    .select({ value: count() })
    .from(chatBookmarks)
    .innerJoin(chats, eq(chats.id, chatBookmarks.chatId))
    .where(eq(chatBookmarks.bookmarkId, bookmarkId));
  return Number(rows[0]?.value ?? 0);
}

async function assertNameAvailable(
  db: Db,
  userId: string,
  name: string,
  excludeId?: string,
): Promise<void> {
  const rows = await db
    .select({ id: bookmarks.id })
    .from(bookmarks)
    .where(and(eq(bookmarks.userId, userId), eq(bookmarks.name, name)))
    .limit(1);
  const existing = rows[0];
  if (existing && existing.id !== excludeId) {
    throw AppError.conflict(
      'BOOKMARK_NAME_TAKEN',
      'A bookmark with that name already exists.',
    );
  }
}

export interface BookmarksRouterDependencies {
  db: Db;
}

export function createBookmarksRouter({ db }: BookmarksRouterDependencies): Router {
  const router = Router();

  // GET /bookmarks — the caller's bookmarks in display order, with chat counts.
  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const rows = await db
        .select()
        .from(bookmarks)
        .where(eq(bookmarks.userId, user.id))
        .orderBy(asc(bookmarks.position), asc(bookmarks.createdAt));

      const counts = rows.length
        ? await db
            .select({
              bookmarkId: chatBookmarks.bookmarkId,
              value: count(),
            })
            .from(chatBookmarks)
            .innerJoin(chats, eq(chats.id, chatBookmarks.chatId))
            .where(eq(chats.userId, user.id))
            .groupBy(chatBookmarks.bookmarkId)
        : [];
      const countByBookmark = new Map(
        counts.map((row) => [row.bookmarkId, Number(row.value)]),
      );

      res.json({
        bookmarks: rows.map((bookmark) =>
          toBookmarkResponse(bookmark, countByBookmark.get(bookmark.id) ?? 0),
        ),
      });
    }),
  );

  // POST /bookmarks — create a bookmark, optionally attaching it to one chat.
  router.post(
    '/',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const body = parseOrThrow(createBookmarkSchema, req.body ?? {});

      const totals = await db
        .select({ value: count() })
        .from(bookmarks)
        .where(eq(bookmarks.userId, user.id));
      if (Number(totals[0]?.value ?? 0) >= LIMITS.BOOKMARKS_PER_USER) {
        throw AppError.conflict(
          'CONFLICT',
          `You can save up to ${LIMITS.BOOKMARKS_PER_USER} bookmarks.`,
        );
      }

      if (body.chatId) {
        const ownedChat = await db
          .select({ id: chats.id })
          .from(chats)
          .where(and(eq(chats.id, body.chatId), eq(chats.userId, user.id)))
          .limit(1);
        if (!ownedChat[0]) {
          throw AppError.notFound('Chat not found.');
        }
      }

      await assertNameAvailable(db, user.id, body.name);

      const positions = await db
        .select({ value: sql<number>`coalesce(max(${bookmarks.position}), -1)` })
        .from(bookmarks)
        .where(eq(bookmarks.userId, user.id));
      const nextPosition = Number(positions[0]?.value ?? -1) + 1;

      let created: BookmarkRow;
      try {
        const inserted = await db
          .insert(bookmarks)
          .values({
            userId: user.id,
            name: body.name,
            description: body.description,
            position: nextPosition,
          })
          .returning();
        const row = inserted[0];
        if (!row) {
          throw AppError.internal();
        }
        created = row;
      } catch (error) {
        // Unique index race: two requests created the same name at once.
        if (
          typeof error === 'object' &&
          error !== null &&
          'cause' in error &&
          (error.cause as { code?: string } | undefined)?.code === '23505'
        ) {
          throw AppError.conflict(
            'BOOKMARK_NAME_TAKEN',
            'A bookmark with that name already exists.',
          );
        }
        throw error;
      }

      if (body.chatId) {
        await db
          .insert(chatBookmarks)
          .values({ chatId: body.chatId, bookmarkId: created.id })
          .onConflictDoNothing();
      }

      res.status(201).json({
        ...toBookmarkResponse(created, body.chatId ? 1 : 0),
      });
    }),
  );

  // PATCH /bookmarks/:id — rename, edit the description, or move it.
  router.patch(
    '/:id',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const bookmarkId = parseBookmarkId(req.params.id);
      const body = parseOrThrow(updateBookmarkSchema, req.body ?? {});
      const existing = await getOwnedBookmark(db, bookmarkId, user.id);

      if (body.name !== undefined && body.name !== existing.name) {
        await assertNameAvailable(db, user.id, body.name, bookmarkId);
      }

      const updates: Partial<typeof bookmarks.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (body.name !== undefined) updates.name = body.name;
      if (body.description !== undefined) updates.description = body.description;
      if (body.position !== undefined) updates.position = body.position;

      const updated = await db
        .update(bookmarks)
        .set(updates)
        .where(and(eq(bookmarks.id, bookmarkId), eq(bookmarks.userId, user.id)))
        .returning();
      const bookmark = updated[0];
      if (!bookmark) {
        throw AppError.notFound('Bookmark not found.');
      }

      res.json(
        toBookmarkResponse(bookmark, await countChatsForBookmark(db, bookmarkId)),
      );
    }),
  );

  // DELETE /bookmarks/:id — idempotent; chat links cascade with the row.
  router.delete(
    '/:id',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const bookmarkId = parseBookmarkId(req.params.id);
      await db
        .delete(bookmarks)
        .where(and(eq(bookmarks.id, bookmarkId), eq(bookmarks.userId, user.id)));
      res.status(204).send();
    }),
  );

  return router;
}

/** Shared helper for the chats router: the bookmark ids attached to one chat. */
export async function getChatBookmarkIds(db: Db, chatId: string): Promise<string[]> {
  const rows = await db
    .select({ bookmarkId: chatBookmarks.bookmarkId })
    .from(chatBookmarks)
    .where(eq(chatBookmarks.chatId, chatId))
    .orderBy(asc(chatBookmarks.bookmarkId));
  return rows.map((row) => row.bookmarkId);
}

/** Kept for tests and callers that validate a chat id before linking. */
export { parseChatId };
