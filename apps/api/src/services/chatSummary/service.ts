import { and, asc, eq, gt } from 'drizzle-orm';
import { LIMITS } from '@contexta/shared';
import type { Db } from '../../db/client.js';
import { chats, messages } from '../../db/schema.js';
import type { LLMProvider } from '../llm/index.js';
import type { QuotaService } from '../quota/index.js';

export const SUMMARY_PROMPT = `Summarize this conversation in at most 250 words for use as memory.

Keep:
- the user's goals
- the topics discussed
- which documents were discussed
- decisions made
- unresolved requests

Do not add information that is not in the conversation. Do not copy long passages from documents. Output only the summary.`;

export interface SummarizeOptions {
  db: Db;
  provider: LLMProvider;
  apiKey: string;
  model: string;
  providerId: string;
  userId: string;
  chatId: string;
  keySource: 'server' | 'byok';
  quota?: QuotaService;
  signal?: AbortSignal;
}

export interface SummarizeResult {
  summarized: boolean;
  messageCount: number;
}

/**
 * Compresses old messages into `chats.summary` once the chat grows past the
 * threshold. Failures are swallowed: an answer must never wait for this.
 */
export async function maybeSummarizeChat(
  options: SummarizeOptions,
): Promise<SummarizeResult> {
  const {
    db,
    provider,
    apiKey,
    model,
    providerId,
    userId,
    chatId,
    keySource,
    quota,
  } = options;

  const chatRows = await db
    .select({
      summary: chats.summary,
      summaryUptoMessageId: chats.summaryUptoMessageId,
    })
    .from(chats)
    .where(eq(chats.id, chatId))
    .limit(1);
  const chat = chatRows[0];
  if (!chat) return { summarized: false, messageCount: 0 };

  const filters = [eq(messages.chatId, chatId)];
  if (chat.summaryUptoMessageId) {
    // Compare by creation time of the last summarized message.
    const boundary = await db
      .select({ createdAt: messages.createdAt })
      .from(messages)
      .where(eq(messages.id, chat.summaryUptoMessageId))
      .limit(1);
    if (boundary[0]) filters.push(gt(messages.createdAt, boundary[0].createdAt));
  }
  const rows = await db
    .select({
      id: messages.id,
      role: messages.role,
      content: messages.content,
      kind: messages.kind,
      createdAt: messages.createdAt,
    })
    .from(messages)
    .where(and(...filters))
    .orderBy(asc(messages.createdAt));

  if (rows.length <= LIMITS.SUMMARIZE_WHEN_MESSAGES_EXCEED) {
    return { summarized: false, messageCount: rows.length };
  }

  const keep = LIMITS.HISTORY_RECENT_MESSAGES;
  const toSummarize = rows.slice(0, Math.max(0, rows.length - keep));
  if (toSummarize.length === 0) {
    return { summarized: false, messageCount: rows.length };
  }

  const transcript = toSummarize
    .map((row) => {
      const label = row.role === 'user' ? 'User' : 'Assistant';
      const prefix = row.kind === 'web_answer' ? '[web answer] ' : '';
      return `${label}: ${prefix}${row.content.slice(0, 2000)}`;
    })
    .join('\n\n');

  const system = chat.summary
    ? `${SUMMARY_PROMPT}\n\nEXISTING SUMMARY:\n${chat.summary}`
    : SUMMARY_PROMPT;

  let summary = '';
  let tokensIn = 0;
  let tokensOut = 0;
  for await (const chunk of provider.stream({
    model,
    system,
    messages: [{ role: 'user', content: transcript }],
    apiKey,
    signal: options.signal,
  })) {
    if (chunk.text) summary += chunk.text;
    if (chunk.usage) {
      tokensIn = chunk.usage.in || tokensIn;
      tokensOut = chunk.usage.out || tokensOut;
    }
  }
  summary = summary.trim();
  if (!summary) {
    return { summarized: false, messageCount: rows.length };
  }

  const lastSummarized = toSummarize[toSummarize.length - 1];
  if (!lastSummarized) return { summarized: false, messageCount: rows.length };

  await db
    .update(chats)
    .set({
      summary: summary.slice(0, 4000),
      summaryUptoMessageId: lastSummarized.id,
    })
    .where(eq(chats.id, chatId));

  if (quota) {
    await quota.recordUsageEvent(
      {
        userId,
        kind: 'summary',
        keySource,
        provider: providerId,
        model,
      },
      { tokensIn, tokensOut },
    );
  }

  return { summarized: true, messageCount: rows.length };
}
