import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { chats, messages, usageEvents } from '../../src/db/schema.js';
import { LIMITS } from '@contexta/shared';
import {
  MemoryQuotaStore,
  QuotaService,
} from '../../src/services/quota/index.js';
import { maybeSummarizeChat } from '../../src/services/chatSummary/service.js';
import type { LLMProvider } from '../../src/services/llm/index.js';
import { createTestDatabase, type TestDatabase } from '../helpers/testDb.js';
import { seedUser } from '../helpers/seed.js';

function fakeProvider(summary: string, usage = { in: 30, out: 10 }): LLMProvider {
  return {
    id: 'fake',
    async *stream() {
      yield { text: summary };
      yield { usage };
    },
  } as unknown as LLMProvider;
}

describe('chat history summarization', () => {
  let database: TestDatabase;
  let quota: QuotaService;

  beforeAll(async () => {
    database = await createTestDatabase();
  });

  afterAll(async () => {
    await database.close();
  });

  beforeEach(() => {
    quota = new QuotaService(database.db, new MemoryQuotaStore(), {
      globalDailyCap: 100,
    });
  });

  async function seedChat(messageCount: number) {
    const user = await seedUser(database.db);
    const [chat] = await database.db
      .insert(chats)
      .values({ userId: user.id, title: 'Long chat' })
      .returning();
    if (!chat) throw new Error('chat not created');

    const base = Date.now() - messageCount * 1000;
    const values = Array.from({ length: messageCount }, (_, index) => ({
      chatId: chat.id,
      role: index % 2 === 0 ? 'user' : 'assistant',
      kind: index % 2 === 0 ? 'question' : 'doc_answer',
      content: `Message number ${index + 1}`,
      createdAt: new Date(base + index * 1000),
    }));
    await database.db.insert(messages).values(values);
    const rows = await database.db
      .select()
      .from(messages)
      .where(eq(messages.chatId, chat.id))
      .orderBy(asc(messages.createdAt), asc(messages.id));
    return { user, chat, rows };
  }

  it('does nothing below the threshold', async () => {
    const { user, chat } = await seedChat(
      LIMITS.SUMMARIZE_WHEN_MESSAGES_EXCEED,
    );
    let called = false;
    const provider = {
      id: 'fake',
      async *stream() {
        called = true;
        yield { text: 'summary' };
      },
    } as unknown as LLMProvider;

    const result = await maybeSummarizeChat({
      db: database.db,
      provider,
      apiKey: 'key',
      model: 'flash',
      providerId: 'gemini',
      userId: user.id,
      chatId: chat.id,
      keySource: 'server',
      quota,
    });

    expect(result.summarized).toBe(false);
    expect(called).toBe(false);
  });

  it('summarizes old messages and records usage without charging a question', async () => {
    const messageCount = LIMITS.SUMMARIZE_WHEN_MESSAGES_EXCEED + 1;
    const { user, chat, rows } = await seedChat(messageCount);
    const provider = fakeProvider('The user asked about leave policy.');

    const result = await maybeSummarizeChat({
      db: database.db,
      provider,
      apiKey: 'key',
      model: 'flash',
      providerId: 'gemini',
      userId: user.id,
      chatId: chat.id,
      keySource: 'server',
      quota,
    });

    expect(result.summarized).toBe(true);

    const [saved] = await database.db
      .select()
      .from(chats)
      .where(eq(chats.id, chat.id));
    expect(saved?.summary).toContain('leave policy');
    const expectedBoundary = rows[messageCount - LIMITS.HISTORY_RECENT_MESSAGES - 1];
    expect(saved?.summaryUptoMessageId).toBe(expectedBoundary?.id);

    const events = await database.db
      .select()
      .from(usageEvents)
      .where(eq(usageEvents.userId, user.id));
    expect(events).toHaveLength(1);
    expect(events[0]?.kind).toBe('summary');
    expect(events[0]?.tokensIn).toBe(30);
    expect(events[0]?.tokensOut).toBe(10);
  });

  it('merges the existing summary into the next summarization pass', async () => {
    const messageCount = LIMITS.SUMMARIZE_WHEN_MESSAGES_EXCEED + 1;
    const { user, chat } = await seedChat(messageCount);
    await maybeSummarizeChat({
      db: database.db,
      provider: fakeProvider('First summary.'),
      apiKey: 'key',
      model: 'flash',
      providerId: 'gemini',
      userId: user.id,
      chatId: chat.id,
      keySource: 'server',
      quota,
    });

    const extra = Array.from({ length: LIMITS.HISTORY_RECENT_MESSAGES }, (_, index) => ({
      chatId: chat.id,
      role: index % 2 === 0 ? 'user' : 'assistant',
      kind: index % 2 === 0 ? 'question' : 'doc_answer',
      content: `Later message ${index + 1}`,
      createdAt: new Date(Date.now() + index * 1000),
    }));
    await database.db.insert(messages).values(extra);

    let systemSeen = '';
    const provider = {
      id: 'fake',
      async *stream(input: { system: string }) {
        systemSeen = input.system;
        yield { text: 'Merged summary.' };
      },
    } as unknown as LLMProvider;

    const result = await maybeSummarizeChat({
      db: database.db,
      provider,
      apiKey: 'key',
      model: 'flash',
      providerId: 'gemini',
      userId: user.id,
      chatId: chat.id,
      keySource: 'server',
      quota,
    });

    expect(result.summarized).toBe(true);
    expect(systemSeen).toContain('EXISTING SUMMARY');
    expect(systemSeen).toContain('First summary.');
  });
});
