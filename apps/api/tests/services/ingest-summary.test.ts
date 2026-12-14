import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import express from 'express';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { documentPages, documents, documentSummaries } from '../../src/db/schema.js';
import { createDocumentsRouter } from '../../src/routes/documents/index.js';
import { isCorruptedPdfText } from '../../src/services/ingest/pdf.js';
import { runIngest } from '../../src/services/ingest/pipeline.js';
import { buildExtractiveSummary } from '../../src/services/ingestion/summary.js';
import type { LLMProvider } from '../../src/services/llm/index.js';
import { FakeStorage } from '../helpers.js';
import { seedDocument, seedUser } from '../helpers/seed.js';
import { createTestDatabase, type TestDatabase } from '../helpers/testDb.js';

describe('ingestion summary & pdf corruption detection', () => {
  let database: TestDatabase;
  let storage: FakeStorage;

  beforeAll(async () => {
    database = await createTestDatabase();
    storage = new FakeStorage();
  });

  afterAll(async () => {
    await database.close();
  });

  it('detects corrupted PUA / replacement glyph PDF pages', () => {
    expect(isCorruptedPdfText('\uE001\uE002\uE003\uE004\uFFFD\uFFFD abc')).toBe(true);
    expect(
      isCorruptedPdfText('Full Stack Engineering Roadmap: PostgreSQL, pgvector, and Express.'),
    ).toBe(false);
  });

  it('builds a clean structured extractive summary from parsed pages', () => {
    const summary = buildExtractiveSummary([
      {
        pageNumber: 1,
        text: '# Architecture\nContexta ingests PDFs, DOCX, and TXT files safely. It tracks page numbers for citations.',
      },
      {
        pageNumber: 2,
        text: '# Security\nAPI keys are encrypted with AES-256-GCM at rest. Redis enforces per-user rate limits.',
      },
    ]);

    expect(summary.overview).toContain('Contexta ingests PDFs');
    expect(summary.keyPoints.length).toBeGreaterThanOrEqual(2);
    expect(summary.sections).toHaveLength(2);
    expect(summary.sections[0]?.pageStart).toBe(1);
    expect(summary.sections[1]?.pageStart).toBe(2);
  });

  it('stores summary during runIngest when an LLM provider is supplied', async () => {
    const user = await seedUser(database.db);
    const document = await seedDocument(database.db, user.id, {
      status: 'uploaded',
      name: 'roadmap.txt',
    });
    await storage.upload(
      document.storageKey,
      Buffer.from('Full Stack Engineering Roadmap covers Next.js and PostgreSQL.'),
      'text/plain',
    );

    const fakeLlm: LLMProvider = {
      id: 'mock',
      async *stream() {
        yield {
          text: JSON.stringify({
            overview: 'Roadmap covering Next.js and PostgreSQL.',
            keyPoints: ['Uses Next.js App Router', 'Uses PostgreSQL'],
            sections: [
              { title: 'Overview', pageStart: 1, pageEnd: 1, summary: 'Stack summary.' },
            ],
          }),
        };
      },
    };

    const result = await runIngest(document.id, {
      db: database.db,
      storage,
      embedder: null,
      llm: fakeLlm,
    });
    expect(result.status).toBe('ready');

    const [savedDoc] = await database.db
      .select()
      .from(documents)
      .where(eq(documents.id, document.id));
    expect(savedDoc?.summaryStatus).toBe('ready');

    const summaryRows = await database.db
      .select()
      .from(documentSummaries)
      .where(eq(documentSummaries.documentId, document.id));
    expect(summaryRows.length).toBe(2);
  });

  it('POST /documents/:id/summary falls back to clean extractive brief from document_pages without an LLM key', async () => {
    const user = await seedUser(database.db);
    const document = await seedDocument(database.db, user.id, {
      status: 'ready',
      name: 'roadmap.pdf',
    });
    await database.db
      .update(documents)
      .set({ mime: 'application/pdf', pageCount: 1, summaryStatus: 'pending' })
      .where(eq(documents.id, document.id));
    await database.db.insert(documentPages).values({
      documentId: document.id,
      pageNumber: 1,
      text: 'Full Stack Engineering Roadmap describes frontend performance, Express APIs, and Postgres persistence.',
      tokenEstimate: 20,
    });

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.user = {
        id: user.id,
        email: user.email,
        name: user.name ?? 'User',
        emailVerified: true,
      };
      next();
    });
    app.use('/documents', createDocumentsRouter({ db: database.db, storage }));

    const res = await request(app)
      .post(`/documents/${document.id}/summary`);

    expect(res.status).toBe(200);
    expect(res.body.overview).toContain('Full Stack Engineering Roadmap');
    expect(Array.isArray(res.body.keyPoints)).toBe(true);
    expect(Array.isArray(res.body.sections)).toBe(true);
  });
});
