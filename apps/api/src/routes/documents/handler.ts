import { ContextaError } from "@contexta/shared";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { Router, type Request, type Response, type NextFunction } from "express";
import multer from "multer";
import { v4 as uuid } from "uuid";
import { db as defaultDb } from "../../db/client.js";
import {
  chunks as chunksTable,
  documentPages,
  documents as documentsTable,
  documentSummaries,
  jobs as jobsTable,
  llmKeys,
  providerKeys,
  users,
} from "../../db/schema.js";
import type { Embedder } from "../../services/embedding/embedder.js";
import {
  MAX_DOCUMENTS_PER_USER,
  MAX_FILE_SIZE_BYTES,
  validateUpload,
} from "../../services/ingestion/validation.js";
import {
  buildExtractiveSummary,
  generateAndStoreSummary,
  getStoredSummary,
  resolveSummaryCredentials,
} from "../../services/ingestion/summary.js";
import { parseDocument, type ParsedDocument } from "../../services/ingestion/parse.js";
import { getStorageService, type StorageService } from "../../services/storage.js";
import {
  getVectorStoreFromEnv,
  resolveVectorNamespace,
  type VectorStore,
} from "../../services/vector/index.js";
import type { JobQueue } from "../../queue/queue.js";
import { PgQueue } from "../../queue/pgQueue.js";
import type { LLMProvider } from "../../services/llm/index.js";

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
  },
});

function handleUploadFile(req: Request, res: Response, next: NextFunction): void {
  uploadMiddleware.single("file")(req, res, (err: any) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
        res.status(413).json({
          error: {
            code: "FILE_TOO_LARGE",
            message: "File exceeds 10 MB limit",
          },
        });
        return;
      }
      if (err instanceof multer.MulterError) {
        res.status(400).json({
          error: {
            code: "VALIDATION_ERROR",
            message: err.message || "File upload failed",
          },
        });
        return;
      }
      next(err);
      return;
    }
    next();
  });
}

export interface DocumentsDeps {
  db?: any;
  storage?: StorageService;
  vectorStore?: VectorStore | null;
  queue?: JobQueue;
  embedder?: Embedder;
  llm?: LLMProvider;
  masterKey?: Buffer;
}

export function createDocumentsRouter(deps: DocumentsDeps = {}): Router {
  const router = Router();
  const db = deps.db ?? defaultDb;
  const storage = deps.storage ?? getStorageService();
  const queue = deps.queue ?? new PgQueue(db);

  function getUserId(req: Request): string | null {
    // Better Auth session, custom header for testing/internal, or null
    return (
      (req as any).user?.id ||
      (req.headers["x-user-id"] as string) ||
      null
    );
  }

  // ── POST /documents — Upload document ──
  router.post(
    "/",
    handleUploadFile,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const file = req.file;
        if (!file) {
          throw new ContextaError({
            code: "VALIDATION_ERROR",
            message: "No file was provided in the upload",
            status: 400,
          });
        }

        const userId = getUserId(req);
        const isDemo = req.body?.isDemo === "true" || req.body?.isDemo === true;

        // Anonymous users can never upload documents (plan.md 15.3: "No uploads ... for anonymous users")
        if (!userId) {
          throw new ContextaError({
            code: "UNAUTHORIZED",
            message: "Authentication required to upload documents",
            status: 401,
          });
        }

        // Phase 10: free-tier users must acknowledge the Gemini privacy notice
        // before their first upload. Users with their own key are exempt.
        if (!isDemo) {
          const [profile] = await db
            .select({ privacyConsentAt: users.privacyConsentAt })
            .from(users)
            .where(eq(users.id, userId))
            .limit(1);

          if (profile && !profile.privacyConsentAt) {
            const [ownKey] = await db
              .select({ id: llmKeys.id })
              .from(llmKeys)
              .where(and(eq(llmKeys.userId, userId), eq(llmKeys.isActive, true)))
              .limit(1);
            const [legacyKey] = ownKey
              ? []
              : await db
                  .select({ id: providerKeys.id })
                  .from(providerKeys)
                  .where(eq(providerKeys.userId, userId))
                  .limit(1);

            if (!ownKey && !legacyKey) {
              throw new ContextaError({
                code: "PRIVACY_ACK_REQUIRED",
                message:
                  "Please read and accept the privacy notice before uploading your first document.",
                status: 403,
              });
            }
          }
        }

        // Check document count limit for authenticated users (plan.md 14.4)
        if (!isDemo) {
          const userDocs = await db
            .select()
            .from(documentsTable)
            .where(eq(documentsTable.userId, userId));

          if (userDocs.length >= MAX_DOCUMENTS_PER_USER) {
            throw new ContextaError({
              code: "VALIDATION_ERROR",
              message: `Maximum limit of ${MAX_DOCUMENTS_PER_USER} documents reached`,
              status: 400,
            });
          }
        }

        // Validate file type, size, and magic bytes
        const { mime } = validateUpload({
          originalname: file.originalname,
          mimetype: file.mimetype,
          size: file.size,
          buffer: file.buffer,
        });

        const docId = uuid();
        const storageKey = `documents/${docId}/${file.originalname}`;

        try {
          // Upload original file to Object Storage
          await storage.upload(storageKey, file.buffer, mime);

          // Create document record in database
          await db.insert(documentsTable).values({
            id: docId,
            userId: isDemo ? null : userId,
            name: file.originalname,
            mime,
            sizeBytes: file.size,
            storageKey,
            status: "uploaded",
            summaryStatus: "pending",
            isDemo,
          });

          // Enqueue background ingestion job
          await queue.enqueue({ documentId: docId });
        } catch (innerErr) {
          await storage.delete(storageKey).catch(() => {});
          throw innerErr;
        }

        return res.status(201).json({
          id: docId,
          status: "uploaded",
        });
      } catch (err: any) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(413).json({
            error: {
              code: "FILE_TOO_LARGE",
              message: "File exceeds 10 MB limit",
            },
          });
        }
        if (err instanceof ContextaError) {
          return res.status(err.status).json({
            error: {
              code: err.code,
              message: err.message,
            },
          });
        }
        next(err);
      }
    },
  );

  // ── GET /documents — List user documents ──
  router.get("/", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = getUserId(req);

      let rows: any[];
      if (userId) {
        rows = await db
          .select()
          .from(documentsTable)
          .where(eq(documentsTable.userId, userId))
          .orderBy(desc(documentsTable.createdAt));
      } else {
        // Unauthenticated can only list demo docs
        rows = await db
          .select()
          .from(documentsTable)
          .where(eq(documentsTable.isDemo, true))
          .orderBy(desc(documentsTable.createdAt));
      }

      return res.json(
        rows.map((doc) => ({
          id: doc.id,
          userId: doc.userId,
          name: doc.name,
          mime: doc.mime,
          sizeBytes: doc.sizeBytes,
          status: doc.status,
          error: doc.error,
          pageCount: doc.pageCount,
          isDemo: doc.isDemo,
          summaryStatus: doc.summaryStatus,
          createdAt: doc.createdAt?.toISOString?.() ?? doc.createdAt,
        })),
      );
    } catch (err) {
      next(err);
    }
  });

  // ── GET /documents/:id — Get document status / details ──
  router.get("/:id", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const docId = String(req.params.id);
      const userId = getUserId(req);

      const rows = await db
        .select()
        .from(documentsTable)
        .where(eq(documentsTable.id, docId));

      if (!rows || rows.length === 0) {
        return res.status(404).json({
          error: {
            code: "NOT_FOUND",
            message: "Document not found",
          },
        });
      }

      const doc = rows[0];

      // Scoped check: demo documents are public, private docs require owner (plan.md 13.5 & 15.3)
      if (!doc.isDemo) {
        if (!userId || doc.userId !== userId) {
          return res.status(404).json({
            error: {
              code: "NOT_FOUND",
              message: "Document not found",
            },
          });
        }
      }

      const isoCreatedAt =
        doc.createdAt instanceof Date
          ? doc.createdAt.toISOString()
          : (doc.createdAt?.toISOString?.() ?? String(doc.createdAt || new Date().toISOString()));

      return res.json({
        id: doc.id,
        userId: doc.userId,
        name: doc.name,
        mime: doc.mime,
        sizeBytes: doc.sizeBytes,
        status: doc.status,
        error: doc.error,
        pageCount: doc.pageCount,
        isDemo: doc.isDemo,
        summaryStatus: doc.summaryStatus,
        createdAt: isoCreatedAt,
      });
    } catch (err) {
      next(err);
    }
  });

  // ── DELETE /documents/:id — Delete document ──
  router.delete("/:id", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const docId = String(req.params.id);
      const userId = getUserId(req);

      const rows = await db
        .select()
        .from(documentsTable)
        .where(eq(documentsTable.id, docId));

      if (!rows || rows.length === 0) {
        return res.status(404).json({
          error: {
            code: "NOT_FOUND",
            message: "Document not found",
          },
        });
      }

      const doc = rows[0];

      if (doc.isDemo) {
        return res.status(403).json({
          error: {
            code: "FORBIDDEN",
            message: "Demo documents cannot be deleted",
          },
        });
      }

      if (!userId || doc.userId !== userId) {
        return res.status(404).json({
          error: {
            code: "NOT_FOUND",
            message: "Document not found",
          },
        });
      }

      // Remove external vectors (if Pinecone enabled) + object storage
      const vectorStore =
        deps.vectorStore !== undefined ? deps.vectorStore : getVectorStoreFromEnv();
      if (vectorStore) {
        const ns = resolveVectorNamespace(doc.userId, doc.isDemo);
        await vectorStore.deleteDocument(ns, docId).catch(() => undefined);
      }
      await storage.delete(doc.storageKey);

      // Remove chunks and summaries
      await db.delete(chunksTable).where(eq(chunksTable.documentId, docId));
      await db.delete(documentSummaries).where(eq(documentSummaries.documentId, docId));

      // Remove document record
      await db.delete(documentsTable).where(eq(documentsTable.id, docId));

      return res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  // ── POST /documents/:id/retry — Re-queue a failed document (max 3 tries) ──
  router.post("/:id/retry", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const docId = String(req.params.id);
      const userId = getUserId(req);
      if (!userId) {
        return res.status(401).json({
          error: { code: "UNAUTHORIZED", message: "Authentication required" },
        });
      }

      const rows = await db
        .select()
        .from(documentsTable)
        .where(eq(documentsTable.id, docId));
      const doc = rows[0];
      if (!doc || doc.userId !== userId) {
        return res.status(404).json({
          error: { code: "NOT_FOUND", message: "Document not found" },
        });
      }
      if (doc.status === "ready" || doc.status === "processing") {
        return res.status(409).json({
          error: {
            code: "CONFLICT",
            message:
              doc.status === "ready"
                ? "This document is already ready."
                : "This document is already being processed.",
          },
        });
      }

      const [attemptsRow] = await db
        .select({ maxAttempts: sql<number>`coalesce(max(${jobsTable.attempts}), 0)::int` })
        .from(jobsTable)
        .where(eq(jobsTable.documentId, docId));
      if ((attemptsRow?.maxAttempts ?? 0) >= 3) {
        return res.status(409).json({
          error: {
            code: "INGESTION_FAILED",
            message: "This document failed too many times. Upload it again.",
          },
        });
      }

      await db
        .update(documentsTable)
        .set({ status: "uploaded", error: null, errorCode: null })
        .where(eq(documentsTable.id, docId));
      await queue.enqueue({ documentId: docId });

      return res.status(202).json({ id: docId, status: "uploaded" });
    } catch (err) {
      next(err);
    }
  });

  // ── GET /documents/:id/summary — Get document summary ──
  router.get("/:id/summary", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const docId = String(req.params.id);
      const userId = getUserId(req);

      const rows = await db
        .select()
        .from(documentsTable)
        .where(eq(documentsTable.id, docId));

      if (!rows || rows.length === 0) {
        return res.status(404).json({
          error: {
            code: "NOT_FOUND",
            message: "Document not found",
          },
        });
      }

      const doc = rows[0];
      if (!doc.isDemo) {
        if (!userId || doc.userId !== userId) {
          return res.status(404).json({
            error: {
              code: "NOT_FOUND",
              message: "Document not found",
            },
          });
        }
      }

      const summary = await getStoredSummary(docId, db);

      if (!summary) {
        return res.status(404).json({
          error: {
            code: "NOT_FOUND",
            message: "Document summary not found or not yet generated",
          },
        });
      }

      return res.json(summary);
    } catch (err) {
      next(err);
    }
  });

  // ── POST /documents/:id/summary — Trigger on-demand document summary ──
  router.post("/:id/summary", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const docId = String(req.params.id);
      const userId = getUserId(req);

      const rows = await db
        .select()
        .from(documentsTable)
        .where(eq(documentsTable.id, docId));

      if (!rows || rows.length === 0) {
        return res.status(404).json({
          error: {
            code: "NOT_FOUND",
            message: "Document not found",
          },
        });
      }

      const doc = rows[0];
      if (!doc.isDemo) {
        if (!userId || doc.userId !== userId) {
          return res.status(404).json({
            error: {
              code: "NOT_FOUND",
              message: "Document not found",
            },
          });
        }
      }

      if (doc.status !== "ready") {
        return res.status(400).json({
          error: {
            code: "DOCUMENT_NOT_READY",
            message: "Document must be in ready status before summarizing",
          },
        });
      }

      // If already ready, return stored summary
      if (doc.summaryStatus === "ready") {
        const stored = await getStoredSummary(docId, db);
        if (stored) {
          return res.json(stored);
        }
      }

      // Prefer already-extracted pages from `document_pages` (supports Vision/OCR docs too)
      let parsedDoc: ParsedDocument | null = null;
      try {
        const pageRows = await db
          .select({
            pageNumber: documentPages.pageNumber,
            text: documentPages.text,
          })
          .from(documentPages)
          .where(eq(documentPages.documentId, docId))
          .orderBy(asc(documentPages.pageNumber));
        if (Array.isArray(pageRows) && pageRows.length > 0) {
          const pages = pageRows.map((p: { pageNumber: number; text: string }) => ({
            pageNumber: p.pageNumber,
            text: p.text,
          }));
          parsedDoc = {
            pages,
            pageCount: doc.pageCount ?? pages.length,
            totalText: pages.map((p) => p.text).join("\n\n").trim(),
          };
        }
      } catch {
        // Mock DB in unit tests may not implement orderBy; fall back to storage
      }

      if (!parsedDoc) {
        const fileBuffer = await storage.download(doc.storageKey);
        parsedDoc = await parseDocument(fileBuffer, doc.mime as any);
      }

      const creds = deps.llm
        ? null
        : await resolveSummaryCredentials({
            db,
            masterKey: deps.masterKey,
            userId: doc.userId ?? userId,
          });

      if (deps.llm || creds) {
        const summary = await generateAndStoreSummary(
          docId,
          parsedDoc,
          db,
          deps.llm,
          creds ?? undefined,
        );
        if (summary) {
          return res.json(summary);
        }
      }

      if (parsedDoc.pages.length > 0) {
        return res.json(buildExtractiveSummary(parsedDoc.pages));
      }

      return res.status(500).json({
        error: {
          code: "INGESTION_FAILED",
          message: "Failed to generate document summary",
        },
      });
    } catch (err: any) {
      if (err instanceof ContextaError) {
        return res.status(err.status).json({
          error: {
            code: err.code,
            message: err.message,
          },
        });
      }
      next(err);
    }
  });

  return router;
}
