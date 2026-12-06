import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Env } from '../../src/config/env.js';
import { ensureDemoDocument, DEMO_DOCUMENT_ID } from '../../src/services/demo/document.js';
import { MemoryDemoHistoryStore } from '../../src/services/demo/history.js';
import {
  MemoryQuotaStore,
  QuotaService,
} from '../../src/services/quota/index.js';
import { createDemoRouter } from '../../src/routes/demo/index.js';
import type { LLMProvider } from '../../src/services/llm/index.js';
import { createTestDatabase, type TestDatabase } from '../helpers/testDb.js';
import { testEnv } from '../helpers/app.js';

function parseEvents(raw: string): Array<{ event: string; data: any }> {
  const events: Array<{ event: string; data: any }> = [];
  let current = '';
  for (const line of raw.split('\n')) {
    if (line.startsWith('event: ')) current = line.slice(7).trim();
    if (line.startsWith('data: ')) {
      try {
        events.push({ event: current, data: JSON.parse(line.slice(6)) });
      } catch {
        // ignore comments
      }
    }
  }
  return events;
}

function fakeProvider(answer: string): LLMProvider {
  return {
    id: 'fake',
    async *stream() {
      yield { text: answer };
      yield { usage: { in: 12, out: 4 } };
    },
  } as unknown as LLMProvider;
}

describe('demo mode', () => {
  let database: TestDatabase;
  let env: Env;
  let quota: QuotaService;
  let history: MemoryDemoHistoryStore;
  let app: express.Express;
  let provider: LLMProvider;

  beforeAll(async () => {
    database = await createTestDatabase();
    await ensureDemoDocument(database.db);
  });

  afterAll(async () => {
    await database.close();
  });

  beforeEach(() => {
    env = testEnv({
      DEMO_HISTORY_TTL_SECONDS: 3600,
      DEMO_DAILY_CAP: 1,
    });
    quota = new QuotaService(database.db, new MemoryQuotaStore(), {
      globalDailyCap: 100,
      demoDailyCap: 1,
    });
    history = new MemoryDemoHistoryStore(3600_000);
    provider = fakeProvider('You get 25 days of leave. [p.2]');

    app = express();
    app.use(express.json());
    app.use(
      '/api/demo',
      createDemoRouter({
        db: database.db,
        env,
        quota,
        history,
        getProviderFn: () => provider,
      }),
    );
  });

  it('creates a signed demo session and exposes the sample document', async () => {
    const agent = request.agent(app);
    const res = await agent.post('/api/demo/session').send({});

    expect(res.status).toBe(200);
    expect(res.body.document.id).toBe(DEMO_DOCUMENT_ID);
    expect(res.body.demoQuestionsCap).toBe(1);
    expect(res.body.demoQuestionsRemaining).toBe(1);
    expect(res.headers['set-cookie']?.[0]).toContain('contexta_demo=');
  });

  it('requires a demo session before answering', async () => {
    const res = await request(app)
      .post('/api/demo/messages')
      .send({ content: 'How many leave days?' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('DEMO_SESSION_REQUIRED');
  });

  it('streams an answer, stores history, and enforces the per-IP cap', async () => {
    const agent = request.agent(app);
    await agent.post('/api/demo/session').send({});

    const first = await agent
      .post('/api/demo/messages')
      .send({ content: 'How many annual leave days do I get?' });

    expect(first.status).toBe(200);
    const events = parseEvents(first.text);
    expect(events.find((event) => event.event === 'delta')?.data.delta).toContain(
      '25 days',
    );
    expect(events.find((event) => event.event === 'done')?.data.offerWebSearch).toBe(
      false,
    );

    const session = await agent.get('/api/demo/session');
    expect(session.body.messages).toHaveLength(2);
    expect(session.body.messages[0].content).toContain('annual leave');
    expect(session.body.demoQuestionsRemaining).toBe(0);

    const second = await agent
      .post('/api/demo/messages')
      .send({ content: 'What about sick leave?' });
    expect(second.status).toBe(429);
    expect(second.body.error.code).toBe('DEMO_LIMIT_REACHED');
  });

  it('only sends the demo document to the provider', async () => {
    const seen: string[] = [];
    provider = {
      id: 'fake',
      async *stream(input: { system: string }) {
        seen.push(input.system);
        yield { text: 'ok' };
      },
    } as unknown as LLMProvider;

    const agent = request.agent(app);
    await agent.post('/api/demo/session').send({});
    await agent.post('/api/demo/messages').send({ content: 'What is the policy?' });

    expect(seen).toHaveLength(1);
    expect(seen[0]).toContain('Northwind Labs');
    expect(seen[0]).not.toContain('other user document');
  });

  it('clears the demo transcript on logout', async () => {
    const agent = request.agent(app);
    await agent.post('/api/demo/session').send({});
    await agent.post('/api/demo/messages').send({ content: 'Annual leave?' });

    await agent.delete('/api/demo/session').expect(204);
    const session = await agent.get('/api/demo/session');
    expect(session.status).toBe(401);
  });
});
