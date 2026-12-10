import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../src/lib/errors.js';
import type { QuotaService } from '../../src/services/quota/index.js';
import type { LLMProvider } from '../../src/services/llm/index.js';
import type {
  WebSearchDB,
  WebSearchMessageRow,
  SaveWebAnswerInput,
} from '../../src/routes/webSearch/drizzleWebSearch.js';
import {
  createChatWebSearchRouter,
  createWebSearchRouter,
} from '../../src/routes/webSearch/handler.js';
import type { WebSearchStrategy } from '../../src/services/search/index.js';

const USER_ID = 'user-1';
const CHAT_ID = '11111111-1111-4111-8111-111111111111';
const QUESTION_ID = '22222222-2222-4222-8222-222222222222';
const ANSWER_ID = '33333333-3333-4333-8333-333333333333';

function message(overrides: Partial<WebSearchMessageRow> = {}): WebSearchMessageRow {
  return {
    id: ANSWER_ID,
    chatId: CHAT_ID,
    role: 'assistant',
    kind: 'not_in_doc',
    statusTag: 'NOT_IN_DOC',
    parentMessageId: QUESTION_ID,
    content: 'This is not in your document.',
    sources: null,
    provider: 'gemini',
    model: 'flash',
    keySource: 'server',
    createdAt: new Date('2026-12-06T10:00:01Z'),
    ...overrides,
  };
}

function makeDb() {
  const state: {
    message: WebSearchMessageRow;
    chatUserId: string;
    chatTitle: string;
    saved: SaveWebAnswerInput | null;
    savedUsers: Array<{ id: string; chatId: string; content: string }>;
    question: WebSearchMessageRow;
  } = {
    message: message(),
    chatUserId: USER_ID,
    chatTitle: 'New chat',
    saved: null,
    savedUsers: [],
    question: message({
      id: QUESTION_ID,
      role: 'user',
      kind: 'question',
      parentMessageId: null,
      content: 'What is the refund policy?',
      createdAt: new Date('2026-12-06T10:00:00Z'),
    }),
  };

  const db: WebSearchDB = {
    async getMessageWithChat(messageId) {
      if (messageId !== state.message.id) return null;
      return {
        message: state.message,
        chat: { id: CHAT_ID, userId: state.chatUserId, title: state.chatTitle },
      };
    },
    async getMessage(messageId) {
      return messageId === state.message.id ? state.message : null;
    },
    async findWebAnswer(questionId) {
      if (state.saved && state.saved.parentMessageId === questionId) {
        return message({
          id: state.saved.id,
          content: state.saved.content,
          sources: state.saved.sources,
          parentMessageId: state.saved.parentMessageId,
        });
      }
      return null;
    },
    async findQuestionFor() {
      return state.question;
    },
    async getRecentMessages() {
      return [];
    },
    async getDocumentTexts() {
      return [];
    },
    async saveWebAnswer(input) {
      state.saved = input;
    },
    async getChat(chatId) {
      if (chatId !== CHAT_ID) return null;
      return { id: CHAT_ID, userId: state.chatUserId, title: state.chatTitle };
    },
    async getLatestRecentMessages() {
      return [];
    },
    async saveUserMessage(input) {
      state.savedUsers.push(input);
    },
    async updateChatTitleIfDefault(_chatId, title) {
      if (state.chatTitle === 'New chat') state.chatTitle = title;
    },
  };

  return { db, state };
}

function parseEvents(raw: string): Array<{ event: string; data: any }> {
  const events: Array<{ event: string; data: any }> = [];
  let current = '';
  for (const line of raw.split('\n')) {
    if (line.startsWith('event: ')) current = line.slice(7).trim();
    if (line.startsWith('data: ')) {
      try {
        events.push({ event: current, data: JSON.parse(line.slice(6)) });
      } catch {
        // ignore comments and partial lines
      }
    }
  }
  return events;
}

function makeQuota(overrides: {
  reserveError?: Error;
  remaining?: number;
} = {}) {
  const commit = vi.fn(async () => undefined);
  const refund = vi.fn(async () => undefined);
  const reserve = vi.fn(async () => {
    if (overrides.reserveError) throw overrides.reserveError;
    return { commit, refund, isCharged: true };
  });
  const quota = {
    reserve,
    getStatus: vi.fn(async () => ({
      freeQuestionsUsed: 1,
      freeQuestionsRemaining: overrides.remaining ?? 9,
      freeQuestionsCap: 10,
      hasByokKey: false,
      serverStatus: 'ok' as const,
    })),
  } as unknown as QuotaService;
  return { quota, reserve, commit, refund };
}

function makeStrategy(chunks: Array<Record<string, unknown>>) {
  const answer = vi.fn(async function* () {
    for (const chunk of chunks) yield chunk;
  });
  return { answer } as unknown as WebSearchStrategy & {
    answer: typeof answer;
  };
}

function createApp(options: {
  db: WebSearchDB;
  quota: QuotaService;
  strategy: WebSearchStrategy;
  userId?: string;
}) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as any).user = {
      id: options.userId ?? USER_ID,
      email: 'user@example.com',
      emailVerified: true,
      name: 'Test User',
      image: null,
    };
    next();
  });
  const deps = {
    db: options.db,
    quota: options.quota,
    resolveCredentials: async () => ({
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      apiKey: 'server-key',
      keySource: 'server' as const,
    }),
    getProvider: () => ({}) as LLMProvider,
    createStrategy: () => options.strategy,
  };
  app.use('/api/messages', createWebSearchRouter(deps));
  app.use('/api/chats', createChatWebSearchRouter(deps));
  return app;
}

describe('POST /messages/:id/web-search', () => {
  let dbState: ReturnType<typeof makeDb>;

  beforeEach(() => {
    dbState = makeDb();
  });

  it('streams a web answer, saves it, and charges one question', async () => {
    const { quota, reserve, commit, refund } = makeQuota();
    const strategy = makeStrategy([
      { text: 'The refund policy is 30 days. [1]' },
      { usage: { in: 100, out: 20 } },
      { sources: [{ title: 'Example', url: 'https://example.com/refunds' }] },
    ]);
    const app = createApp({ db: dbState.db, quota, strategy });

    const res = await request(app)
      .post(`/api/messages/${ANSWER_ID}/web-search`)
      .send({});

    expect(res.status).toBe(200);
    const events = parseEvents(res.text);
    expect(events.find((event) => event.event === 'delta')?.data.delta).toContain(
      'refund policy',
    );
    expect(events.find((event) => event.event === 'web_sources')?.data.items).toEqual([
      { title: 'Example', url: 'https://example.com/refunds' },
    ]);
    expect(events.find((event) => event.event === 'done')?.data.offerWebSearch).toBe(
      false,
    );
    expect(reserve).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'web_search', keySource: 'server' }),
    );
    expect(commit).toHaveBeenCalledWith(
      expect.objectContaining({ tokensIn: 100, tokensOut: 20 }),
    );
    expect(refund).not.toHaveBeenCalled();
    expect(dbState.state.saved).toMatchObject({
      parentMessageId: QUESTION_ID,
      sources: [{ title: 'Example', url: 'https://example.com/refunds' }],
    });
  });

  it('replays a saved web answer without searching or charging again', async () => {
    dbState.state.saved = {
      id: ANSWER_ID,
      chatId: CHAT_ID,
      content: 'Saved answer',
      sources: [{ title: 'Saved', url: 'https://example.com/saved' }],
      parentMessageId: QUESTION_ID,
      provider: 'gemini',
      model: 'flash',
      keySource: 'server',
      tokensIn: 10,
      tokensOut: 2,
    };
    const { quota, reserve } = makeQuota();
    const strategy = makeStrategy([{ text: 'should not run' }]);
    const app = createApp({ db: dbState.db, quota, strategy });

    const res = await request(app)
      .post(`/api/messages/${ANSWER_ID}/web-search`)
      .send({});

    expect(res.status).toBe(200);
    const events = parseEvents(res.text);
    expect(events.find((event) => event.event === 'delta')?.data.delta).toBe(
      'Saved answer',
    );
    expect(reserve).not.toHaveBeenCalled();
    expect(strategy.answer).not.toHaveBeenCalled();
  });

  it('refuses a message that was answered from documents', async () => {
    dbState.state.message = message({ kind: 'doc_answer', statusTag: 'ANSWERED' });
    const { quota } = makeQuota();
    const app = createApp({
      db: dbState.db,
      quota,
      strategy: makeStrategy([{ text: 'nope' }]),
    });

    const res = await request(app)
      .post(`/api/messages/${ANSWER_ID}/web-search`)
      .send({});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('WEB_SEARCH_NOT_ALLOWED');
  });

  it('hides another user message behind a 404', async () => {
    dbState.state.chatUserId = 'someone-else';
    const { quota } = makeQuota();
    const app = createApp({
      db: dbState.db,
      quota,
      strategy: makeStrategy([{ text: 'nope' }]),
    });

    const res = await request(app)
      .post(`/api/messages/${ANSWER_ID}/web-search`)
      .send({});
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('does not charge when the search fails', async () => {
    const { quota, refund, commit } = makeQuota();
    const strategy = {
      // eslint-disable-next-line require-yield
      async *answer() {
        throw new Error('provider down');
      },
    } as unknown as WebSearchStrategy;
    const app = createApp({ db: dbState.db, quota, strategy });

    const res = await request(app)
      .post(`/api/messages/${ANSWER_ID}/web-search`)
      .send({});

    expect(res.status).toBe(200);
    const events = parseEvents(res.text);
    expect(events.find((event) => event.event === 'error')?.data.code).toBe(
      'SEARCH_PROVIDER_DOWN',
    );
    expect(commit).not.toHaveBeenCalled();
    expect(refund).toHaveBeenCalled();
  });

  it('returns the quota error before starting a stream', async () => {
    const { quota } = makeQuota({ reserveError: AppError.quotaExhausted() });
    const app = createApp({
      db: dbState.db,
      quota,
      strategy: makeStrategy([{ text: 'nope' }]),
    });

    const res = await request(app)
      .post(`/api/messages/${ANSWER_ID}/web-search`)
      .send({});
    expect(res.status).toBe(402);
    expect(res.body.error.code).toBe('QUOTA_EXHAUSTED_BYOK_REQUIRED');
  });
});

describe('POST /chats/:id/web-search', () => {
  let dbState: ReturnType<typeof makeDb>;

  beforeEach(() => {
    dbState = makeDb();
  });

  it('runs web search directly without waiting on a not_in_doc button click', async () => {
    const { quota, reserve, commit, refund } = makeQuota();
    const strategy = makeStrategy([
      { text: 'Direct answer from web [1].' },
      { usage: { in: 80, out: 15 } },
      { sources: [{ title: 'Source', url: 'https://example.com/direct' }] },
    ]);
    const app = createApp({ db: dbState.db, quota, strategy });

    const res = await request(app)
      .post(`/api/chats/${CHAT_ID}/web-search`)
      .send({ content: 'what is React 19? use the web', query: 'what is React 19?' });

    expect(res.status).toBe(200);
    const events = parseEvents(res.text);
    expect(events.find((e) => e.event === 'delta')?.data.delta).toContain('Direct answer');
    expect(events.find((e) => e.event === 'web_sources')?.data.items).toEqual([
      { title: 'Source', url: 'https://example.com/direct' },
    ]);
    expect(reserve).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(refund).not.toHaveBeenCalled();
    expect(dbState.state.savedUsers).toHaveLength(1);
    expect(dbState.state.savedUsers[0]?.content).toBe('what is React 19? use the web');
    expect(dbState.state.saved?.parentMessageId).toBe(dbState.state.savedUsers[0]?.id);
    expect(dbState.state.chatTitle).toBe('what is React 19?');
  });

  it('hides another user chat behind 404 and does not charge quota', async () => {
    dbState.state.chatUserId = 'someone-else';
    const { quota, reserve } = makeQuota();
    const app = createApp({
      db: dbState.db,
      quota,
      strategy: makeStrategy([{ text: 'nope' }]),
    });

    const res = await request(app)
      .post(`/api/chats/${CHAT_ID}/web-search`)
      .send({ content: 'use the web' });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(reserve).not.toHaveBeenCalled();
  });
});
