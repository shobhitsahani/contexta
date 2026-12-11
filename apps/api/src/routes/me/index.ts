import { and, desc, eq, inArray } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import {
  PRIVACY_NOTICE_TEXT,
  PRIVACY_NOTICE_VERSION,
  PrivacyAckRequestSchema,
} from '@contexta/shared';
import { verifyPassword } from 'better-auth/crypto';
import type { Db } from '../../db/client.js';
import {
  accounts,
  chatDocuments,
  chats,
  documents,
  llmKeys,
  messages,
  providerKeys,
  usage,
  usageEvents,
  users,
} from '../../db/schema.js';
import type { EmailSender } from '../../auth/email.js';
import { accountDeletedEmail } from '../../auth/email.js';
import { AppError, asyncHandler } from '../../lib/errors.js';
import { parseOrThrow } from '../../lib/validate.js';
import { getRequestUser } from '../../middleware/auth.js';
import {
  getStorageService,
  type StorageService,
} from '../../services/storage.js';
import {
  getVectorStoreFromEnv,
  type VectorStore,
} from '../../services/vector/index.js';

const deleteAccountSchema = z.object({
  password: z.string().max(128).optional(),
  /** Required for accounts without a password (e.g. Google-only). */
  confirm: z.string().max(320).optional(),
});

export interface MeRouterDependencies {
  db: Db;
  emailSender?: EmailSender;
  storage?: StorageService;
  vectorStore?: VectorStore | null;
}

/**
 * Account self-service. Deleting the `user` row cascades sessions, accounts,
 * documents, chunks, chats, messages, keys and usage. Stored files and external
 * vector namespaces are removed after the database commit; failed external
 * deletes never block account deletion.
 */
export function createMeRouter({
  db,
  emailSender,
  storage = getStorageService(),
  vectorStore,
}: MeRouterDependencies): Router {
  const router = Router();

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const [profile] = await db
        .select({
          privacyConsentAt: users.privacyConsentAt,
          privacyVersion: users.privacyVersion,
        })
        .from(users)
        .where(eq(users.id, user.id))
        .limit(1);

      res.json({
        user: {
          ...user,
          privacyConsentAt: profile?.privacyConsentAt?.toISOString() ?? null,
          privacyVersion: profile?.privacyVersion ?? null,
        },
        privacy: {
          version: PRIVACY_NOTICE_VERSION,
          text: PRIVACY_NOTICE_TEXT,
        },
      });
    }),
  );

  /**
   * Phase 10: record the upload privacy acknowledgement once. The upload route
   * requires this for free-tier users before their first document.
   */
  router.post(
    '/privacy-ack',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const body = parseOrThrow(PrivacyAckRequestSchema, req.body ?? {});
      const version = body.version ?? PRIVACY_NOTICE_VERSION;

      const [updated] = await db
        .update(users)
        .set({ privacyConsentAt: new Date(), privacyVersion: version })
        .where(eq(users.id, user.id))
        .returning({
          privacyConsentAt: users.privacyConsentAt,
          privacyVersion: users.privacyVersion,
        });

      if (!updated) throw AppError.notFound('User not found.');

      res.json({
        privacyConsentAt: updated.privacyConsentAt?.toISOString() ?? null,
        privacyVersion: updated.privacyVersion,
        noticeVersion: PRIVACY_NOTICE_VERSION,
      });
    }),
  );

  router.get(
    '/export',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);

      const [profileRows, documentRows, chatRows, keyRows, usageRows, eventRows] =
        await Promise.all([
          db.select().from(users).where(eq(users.id, user.id)).limit(1),
          db
            .select({
              id: documents.id,
              name: documents.name,
              mime: documents.mime,
              sizeBytes: documents.sizeBytes,
              status: documents.status,
              pageCount: documents.pageCount,
              createdAt: documents.createdAt,
            })
            .from(documents)
            .where(eq(documents.userId, user.id)),
          db.select().from(chats).where(eq(chats.userId, user.id)),
          db
            .select({
              provider: providerKeys.provider,
              createdAt: providerKeys.createdAt,
            })
            .from(providerKeys)
            .where(eq(providerKeys.userId, user.id)),
          db.select().from(usage).where(eq(usage.userId, user.id)).limit(1),
          db
            .select()
            .from(usageEvents)
            .where(eq(usageEvents.userId, user.id))
            .orderBy(desc(usageEvents.createdAt))
            .limit(1000),
        ]);

      const profile = profileRows[0];
      if (!profile) throw AppError.notFound('User not found.');

      const chatIds = chatRows.map((chat) => chat.id);
      const [messageRows, linkRows, llmKeyRows] = await Promise.all([
        chatIds.length > 0
          ? db
              .select()
              .from(messages)
              .where(inArray(messages.chatId, chatIds))
              .orderBy(messages.createdAt)
          : Promise.resolve([]),
        chatIds.length > 0
          ? db
              .select()
              .from(chatDocuments)
              .where(inArray(chatDocuments.chatId, chatIds))
          : Promise.resolve([]),
        db
          .select({
            provider: llmKeys.provider,
            model: llmKeys.model,
            createdAt: llmKeys.createdAt,
          })
          .from(llmKeys)
          .where(eq(llmKeys.userId, user.id)),
      ]);

      const linksByChat = new Map<string, string[]>();
      for (const link of linkRows) {
        const current = linksByChat.get(link.chatId) ?? [];
        current.push(link.documentId);
        linksByChat.set(link.chatId, current);
      }

      const payload = {
        exportedAt: new Date().toISOString(),
        profile: {
          id: profile.id,
          email: profile.email,
          name: profile.name,
          emailVerified: profile.emailVerified,
          privacyConsentAt: profile.privacyConsentAt?.toISOString() ?? null,
          privacyVersion: profile.privacyVersion,
          createdAt: profile.createdAt.toISOString(),
        },
        documents: documentRows.map((document) => ({
          ...document,
          createdAt: document.createdAt.toISOString(),
        })),
        chats: chatRows.map((chat) => ({
          id: chat.id,
          title: chat.title,
          pinned: chat.pinned,
          pinnedAt: chat.pinnedAt?.toISOString() ?? null,
          createdAt: chat.createdAt.toISOString(),
          updatedAt: chat.updatedAt.toISOString(),
          documentIds: linksByChat.get(chat.id) ?? [],
          messages: messageRows
            .filter((message) => message.chatId === chat.id)
            .map((message) => ({
              id: message.id,
              role: message.role,
              kind: message.kind,
              statusTag: message.statusTag,
              parentMessageId: message.parentMessageId,
              content: message.content,
              sources: message.sources,
              provider: message.provider,
              model: message.model,
              keySource: message.keySource,
              tokensIn: message.tokensIn,
              tokensOut: message.tokensOut,
              createdAt: message.createdAt.toISOString(),
            })),
        })),
        providerKeys: [
          ...keyRows.map((key) => ({
            provider: key.provider,
            createdAt: key.createdAt.toISOString(),
          })),
          ...llmKeyRows.map((key) => ({
            provider: key.provider,
            model: key.model,
            createdAt: key.createdAt.toISOString(),
          })),
        ],
        usage: usageRows[0]
          ? {
              freeTokensUsed: usageRows[0].freeTokensUsed,
              updatedAt: usageRows[0].updatedAt.toISOString(),
            }
          : null,
        usageEvents: eventRows.map((event) => ({
          kind: event.kind,
          provider: event.provider,
          model: event.model,
          tokensIn: event.tokensIn,
          tokensOut: event.tokensOut,
          keySource: event.keySource,
          createdAt: event.createdAt.toISOString(),
        })),
      };

      res.setHeader('Cache-Control', 'no-store');
      res.attachment('contexta-export.json');
      res.type('application/json');
      res.send(JSON.stringify(payload, null, 2));
    }),
  );

  router.delete(
    '/',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const body = parseOrThrow(deleteAccountSchema, req.body ?? {});

      const credentialRows = await db
        .select({ password: accounts.password })
        .from(accounts)
        .where(
          and(
            eq(accounts.userId, user.id),
            eq(accounts.providerId, 'credential'),
          ),
        )
        .limit(1);
      const credential = credentialRows[0];

      if (credential?.password) {
        if (!body.password) {
          throw AppError.badRequest(
            'Enter your password to delete your account.',
            'ACCOUNT_DELETE_CONFIRMATION_REQUIRED',
          );
        }
        const valid = await verifyPassword({
          hash: credential.password,
          password: body.password,
        });
        if (!valid) {
          throw AppError.forbidden('The password is incorrect.');
        }
      } else {
        if (
          !body.confirm ||
          body.confirm.trim().toLowerCase() !== user.email.toLowerCase()
        ) {
          throw AppError.accountConfirmationRequired();
        }
      }

      const files = await db
        .select({ storageKey: documents.storageKey })
        .from(documents)
        .where(eq(documents.userId, user.id));

      await db.delete(users).where(eq(users.id, user.id));

      for (const file of files) {
        await storage.delete(file.storageKey).catch(() => undefined);
      }

      const activeVectorStore =
        vectorStore !== undefined ? vectorStore : getVectorStoreFromEnv();
      if (activeVectorStore) {
        await activeVectorStore.deleteNamespace(user.id).catch(() => undefined);
      }

      if (emailSender) {
        const message = accountDeletedEmail({ name: user.name });
        await emailSender
          .send({ ...message, to: user.email })
          .catch(() => undefined);
      }

      res.status(204).send();
    }),
  );

  return router;
}
