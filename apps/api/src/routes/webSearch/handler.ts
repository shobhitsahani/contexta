import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import type { WebSource } from '@contexta/shared';
import { AppError } from '../../lib/errors.js';
import { getRequestUser } from '../../middleware/auth.js';
import type { QuotaService } from '../../services/quota/index.js';
import type { LLMProvider } from '../../services/llm/index.js';
import type { WebSearchStrategy } from '../../services/search/index.js';
import {
  initSSE,
  sendDelta,
  sendDone,
  sendError,
  sendKeepAlive,
  sendUsage,
  sendWebSources,
} from '../messages/sse.js';
import type { WebSearchDB } from './drizzleWebSearch.js';
import type {
  CredentialResolver,
  WebSearchCredentials,
} from '../../services/llm/credentials.js';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type { WebSearchCredentials, CredentialResolver };

export type StrategyFactory = (input: {
  providerId: string;
  provider: LLMProvider;
}) => WebSearchStrategy;

export interface WebSearchDependencies {
  db: WebSearchDB;
  quota: QuotaService;
  resolveCredentials: CredentialResolver;
  getProvider: (id: string) => LLMProvider;
  createStrategy: StrategyFactory;
}

function parseId(value: string | string[] | undefined): string {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw AppError.notFound('Message not found.');
  }
  return value;
}

/**
 * POST /messages/:id/web-search
 *
 * Only an assistant message that was not answered from the documents may be
 * searched. The user must click the button; nothing here runs automatically.
 */
export function createWebSearchRouter(deps: WebSearchDependencies): Router {
  const router = Router({ mergeParams: true });

  router.post('/:id/web-search', async (req, res) => {
    let keepAlive: ReturnType<typeof setInterval> | undefined;
    let reservation: Awaited<ReturnType<QuotaService['reserve']>> | undefined;
    let committed = false;

    try {
      const user = getRequestUser(req);
      const messageId = parseId(req.params.id);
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

      const credentials = await deps.resolveCredentials(
        user.id,
        user.emailVerified,
      );
      const provider = deps.getProvider(credentials.provider);
      const strategy = deps.createStrategy({
        providerId: credentials.provider,
        provider,
      });

      reservation = await deps.quota.reserve({
        userId: user.id,
        emailVerified: user.emailVerified,
        kind: 'web_search',
        keySource: credentials.keySource,
        provider: credentials.provider,
        model: credentials.model,
      });

      initSSE(res);
      keepAlive = setInterval(() => sendKeepAlive(res), 15_000);

      const abortController = new AbortController();
      req.on('close', () => abortController.abort());

      const documentTexts = await deps.db.getDocumentTexts(
        loaded.message.chatId,
      );
      const recent = await deps.db.getRecentMessages(
        loaded.message.chatId,
        question.createdAt,
        4,
      );
      const history = recent.map((row) => ({
        role: row.role === 'assistant' ? ('assistant' as const) : ('user' as const),
        content: row.content,
      }));

      let answer = '';
      let sources: WebSource[] = [];
      let tokensIn = 0;
      let tokensOut = 0;

      for await (const chunk of strategy.answer({
        question: question.content,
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

      const messageIdOut = uuid();
      await deps.db.saveWebAnswer({
        id: messageIdOut,
        chatId: loaded.message.chatId,
        content: answer,
        sources,
        parentMessageId: question.id,
        provider: credentials.provider,
        model: credentials.model,
        keySource: credentials.keySource,
        tokensIn,
        tokensOut,
      });
      await reservation.commit({
        provider: credentials.provider,
        model: credentials.model,
        tokensIn,
        tokensOut,
      });
      committed = true;

      sendWebSources(res, sources);
      sendUsage(res, tokensIn, tokensOut);
      const status = await deps.quota.getStatus(user.id, user.emailVerified);
      sendDone(res, {
        messageId: messageIdOut,
        freeQuestionsRemaining: status.freeQuestionsRemaining,
        offerWebSearch: false,
      });
      res.end();
    } catch (error) {
      if (res.headersSent) {
        const code =
          error instanceof AppError ? error.code : 'SEARCH_PROVIDER_DOWN';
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
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Something went wrong.',
          },
        });
      }
      if (reservation && !committed) {
        await reservation.refund().catch(() => undefined);
      }
    } finally {
      if (keepAlive) clearInterval(keepAlive);
    }
  });

  return router;
}
