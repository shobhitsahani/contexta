import { Router, type Request, type Response } from 'express';
import { v4 as uuid } from 'uuid';
import { z } from 'zod';
import { LIMITS, type WebSearchUsage, type WebSource } from '@contexta/shared';
import { AppError, asyncHandler } from '../../lib/errors.js';
import { getRequestUser } from '../../middleware/auth.js';
import type { QuotaService } from '../../services/quota/index.js';
import type { LLMProvider } from '../../services/llm/index.js';
import {
  TAVILY_BYOK_USAGE_PROVIDER,
  type WebSearchStrategy,
} from '../../services/search/index.js';
import {
  initSSE,
  sendDelta,
  sendDone,
  sendError,
  sendKeepAlive,
  sendUsage,
  sendWebSources,
} from '../messages/sse.js';
import type { WebSearchDB, WebSearchMessageRow } from './drizzleWebSearch.js';
import type {
  CredentialResolver,
  WebSearchCredentials,
} from '../../services/llm/credentials.js';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const directWebSearchBodySchema = z.object({
  content: z.string().trim().min(1).max(4000),
  query: z.string().trim().min(1).max(4000).optional(),
});

export type { WebSearchCredentials, CredentialResolver };

export type StrategyFactory = (input: {
  providerId: string;
  provider: LLMProvider;
  userTavilyApiKey?: string;
}) => WebSearchStrategy;

export interface WebSearchDependencies {
  db: WebSearchDB;
  quota: QuotaService;
  resolveCredentials: CredentialResolver;
  getProvider: (id: string) => LLMProvider;
  createStrategy: StrategyFactory;
  getUserTavilyKey?: (userId: string) => Promise<string | null>;
  getWebSearchUsage?: (userId: string) => Promise<WebSearchUsage>;
}

function parseId(value: string | string[] | undefined, notFoundLabel: string): string {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw AppError.notFound(notFoundLabel);
  }
  return value;
}

function sendWebSearchFailure(res: Response, error: unknown): void {
  if (res.headersSent) {
    const code = error instanceof AppError ? error.code : 'SEARCH_PROVIDER_DOWN';
    const message =
      error instanceof AppError
        ? error.message
        : 'Web search is unavailable right now.';
    sendError(res, code, message);
    res.end();
  } else if (error instanceof AppError) {
    res.status(error.status).json({
      error: { code: error.code, message: error.message },
    });
  } else {
    res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' },
    });
  }
}

async function streamWebSearchExecution(
  deps: WebSearchDependencies,
  req: Request,
  res: Response,
  input: {
    user: { id: string; emailVerified: boolean };
    chatId: string;
    questionText: string;
    parentMessageId: string;
    recentMessages: WebSearchMessageRow[];
    beforeAnswerSave?: () => Promise<void>;
  },
): Promise<void> {
  let keepAlive: ReturnType<typeof setInterval> | undefined;
  let reservation: Awaited<ReturnType<QuotaService['reserve']>> | undefined;
  let committed = false;

  try {
    const userTavilyApiKey = deps.getUserTavilyKey
      ? await deps.getUserTavilyKey(input.user.id)
      : null;

    if (!userTavilyApiKey && deps.getWebSearchUsage) {
      const searchUsage = await deps.getWebSearchUsage(input.user.id);
      if (searchUsage.keyRequired) {
        throw new AppError(
          402,
          'WEB_SEARCH_KEY_REQUIRED',
          `You have used all ${LIMITS.FREE_WEB_SEARCHES_PER_USER} free web searches. Add your Tavily API key in the Web panel to continue.`,
        );
      }
    }

    const credentials = await deps.resolveCredentials(
      input.user.id,
      input.user.emailVerified,
    );
    const provider = deps.getProvider(credentials.provider);
    const strategy = deps.createStrategy({
      providerId: credentials.provider,
      provider,
      userTavilyApiKey: userTavilyApiKey ?? undefined,
    });

    reservation = await deps.quota.reserve({
      userId: input.user.id,
      emailVerified: input.user.emailVerified,
      kind: 'web_search',
      keySource: credentials.keySource,
      provider: credentials.provider,
      model: credentials.model,
    });

    initSSE(res);
    keepAlive = setInterval(() => sendKeepAlive(res), 15_000);

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) abortController.abort();
    });

    const documentTexts = await deps.db.getDocumentTexts(input.chatId);
    const history = input.recentMessages.map((row) => ({
      role: row.role === 'assistant' ? ('assistant' as const) : ('user' as const),
      content: row.content,
    }));

    let answer = '';
    let sources: WebSource[] = [];
    let tokensIn = 0;
    let tokensOut = 0;

    for await (const chunk of strategy.answer({
      question: input.questionText,
      history,
      provider: credentials.provider,
      model: credentials.model,
      apiKey: credentials.apiKey,
      documentTexts,
      signal: abortController.signal,
    })) {
      if (chunk.text) {
        answer += chunk.text;
        sendDelta(res, chunk.text);
      }
      if (chunk.usage) {
        tokensIn = chunk.usage.in || tokensIn;
        tokensOut = chunk.usage.out || tokensOut;
      }
      if (chunk.sources) {
        sources = chunk.sources;
      }
    }

    if (input.beforeAnswerSave) {
      await input.beforeAnswerSave();
    }

    const messageIdOut = uuid();
    await deps.db.saveWebAnswer({
      id: messageIdOut,
      chatId: input.chatId,
      content: answer,
      sources,
      parentMessageId: input.parentMessageId,
      provider: credentials.provider,
      model: credentials.model,
      keySource: credentials.keySource,
      tokensIn,
      tokensOut,
    });
    const usageProvider = userTavilyApiKey
      ? TAVILY_BYOK_USAGE_PROVIDER
      : credentials.provider;

    await reservation.commit({
      provider: usageProvider,
      model: credentials.model,
      tokensIn,
      tokensOut,
    });
    committed = true;

    sendWebSources(res, sources);
    sendUsage(res, tokensIn, tokensOut);
    const status = await deps.quota.getStatus(
      input.user.id,
      input.user.emailVerified,
    );
    sendDone(res, {
      messageId: messageIdOut,
      freeQuestionsRemaining: status.freeQuestionsRemaining,
      offerWebSearch: false,
    });
    res.end();
  } catch (error) {
    sendWebSearchFailure(res, error);
    if (reservation && !committed) {
      await reservation.refund().catch(() => undefined);
    }
  } finally {
    if (keepAlive) clearInterval(keepAlive);
  }
}

/**
 * POST /messages/:id/web-search
 *
 * Only an assistant message that was not answered from the documents may be
 * searched. The user must click the button or explicitly request web search.
 */
export function createWebSearchRouter(deps: WebSearchDependencies): Router {
  const router = Router({ mergeParams: true });

  router.post('/:id/web-search', async (req, res) => {
    try {
      const user = getRequestUser(req);
      const messageId = parseId(req.params.id, 'Message not found.');
      const loaded = await deps.db.getMessageWithChat(messageId);
      if (!loaded) throw AppError.notFound('Message not found.');
      if (loaded.chat.userId !== user.id) {
        throw AppError.notFound('Message not found.');
      }
      if (loaded.message.kind !== 'not_in_doc') {
        throw AppError.webSearchNotAllowed();
      }

      const question = await deps.db.findQuestionFor(loaded.message);
      if (!question) throw AppError.notFound('Question not found.');

      // Idempotent second click: replay the saved web answer, no charge.
      const existing = await deps.db.findWebAnswer(question.id);
      if (existing) {
        initSSE(res);
        sendDelta(res, existing.content);
        sendWebSources(res, existing.sources ?? []);
        sendDone(res, { messageId: existing.id, offerWebSearch: false });
        res.end();
        return;
      }

      const recent = await deps.db.getRecentMessages(
        loaded.message.chatId,
        question.createdAt,
        4,
      );

      await streamWebSearchExecution(deps, req, res, {
        user,
        chatId: loaded.message.chatId,
        questionText: question.content,
        parentMessageId: question.id,
        recentMessages: recent,
      });
    } catch (error) {
      sendWebSearchFailure(res, error);
    }
  });

  return router;
}

/**
 * POST /chats/:id/web-search
 *
 * Direct web search triggered when the user explicitly writes "use the web"
 * (or equivalent) in their message, without waiting for a NOT_IN_DOC click.
 */
export function createChatWebSearchRouter(deps: WebSearchDependencies): Router {
  const router = Router({ mergeParams: true });

  router.post('/:id/web-search', async (req, res) => {
    try {
      const user = getRequestUser(req);
      const chatId = parseId(req.params.id, 'Chat not found.');
      const parsed = directWebSearchBodySchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({
          error: { code: 'VALIDATION_ERROR', message: parsed.error.message },
        });
        return;
      }

      const chat = await deps.db.getChat?.(chatId);
      if (!chat || chat.userId !== user.id) {
        throw AppError.notFound('Chat not found.');
      }

      const recent = (await deps.db.getLatestRecentMessages?.(chatId, 4)) ?? [];
      const userMessageId = uuid();
      const questionText = parsed.data.query ?? parsed.data.content;

      await streamWebSearchExecution(deps, req, res, {
        user,
        chatId,
        questionText,
        parentMessageId: userMessageId,
        recentMessages: recent,
        beforeAnswerSave: async () => {
          await deps.db.saveUserMessage?.({
            id: userMessageId,
            chatId,
            content: parsed.data.content,
          });
          if (chat.title === 'New chat') {
            const title = questionText.slice(0, 60).trim() || 'New chat';
            await deps.db.updateChatTitleIfDefault?.(chatId, title);
          }
        },
      });
    } catch (error) {
      sendWebSearchFailure(res, error);
    }
  });

  return router;
}

export function createWebSearchUsageRouter(deps: {
  getWebSearchUsage: (userId: string) => Promise<WebSearchUsage>;
}): Router {
  const router = Router();
  router.get(
    '/usage',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const usage = await deps.getWebSearchUsage(user.id);
      res.setHeader('Cache-Control', 'no-store');
      res.json(usage);
    }),
  );
  return router;
}
