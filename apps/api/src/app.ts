import cors from 'cors';
import express, {
  type Express,
  type RequestHandler,
} from 'express';
import helmet from 'helmet';
import { hasUsableFreeChatKey, type Env } from './config/env.js';
import type { Db } from './db/client.js';
import {
  AppError,
  createErrorHandler,
  notFoundHandler,
} from './lib/errors.js';
import type { Logger } from './lib/logger.js';
import { LIMITS } from '@contexta/shared';
import {
  createRateLimiter,
  ipIdentifier,
  userIdentifier,
  type RateLimitStore,
} from './middleware/rateLimit.js';
import { requestId } from './middleware/requestId.js';
import { getLastTestEmail } from './auth/testMailbox.js';
import {
  requireAuth,
  requireVerified,
  type SessionResolver,
} from './middleware/auth.js';
import { createChatsRouter } from './routes/chats/index.js';
import { createBookmarksRouter } from './routes/bookmarks/index.js';
import { createDemoRouter } from './routes/demo/index.js';
import { createDocumentsRouter } from './routes/documents/index.js';
import { createMeRouter } from './routes/me/index.js';
import {
  createDrizzleMessagesDeps,
  createMessagesRouter,
} from './routes/messages/index.js';
import { createSettingsRouter } from './routes/settings/index.js';
import { createUsageRouter } from './routes/usage.js';
import { createVoiceRouter } from './routes/voice.js';
import type { VoiceTokenProvider } from './services/voice/index.js';
import {
  createChatWebSearchRouter,
  createWebSearchRouter,
  createWebSearchUsageRouter,
} from './routes/webSearch/handler.js';
import { createDrizzleWebSearchDB } from './routes/webSearch/drizzleWebSearch.js';
import type { EmailSender } from './auth/email.js';
import { GeminiEmbedder } from './services/ingestion/embed.js';
import { getProvider } from './services/llm/index.js';
import { createCredentialResolver } from './services/llm/credentials.js';
import { maybeSummarizeChat } from './services/chatSummary/service.js';
import type { QuotaService } from './services/quota/index.js';
import type { DemoHistoryStore } from './services/demo/history.js';
import {
  createWebSearchStrategy,
  getUserTavilyKey,
  getWebSearchUsage,
} from './services/search/index.js';
import type { ProviderValidator } from './services/providerValidation.js';

export interface RateLimitConfig {
  authIp: { limit: number; windowMs: number };
  chats: { limit: number; windowMs: number };
  settings: { limit: number; windowMs: number };
  usage: { limit: number; windowMs: number };
  /** Optional so existing callers keep working; defaults come from env. */
  documents?: { limit: number; windowMs: number };
}

export interface CreateAppDependencies {
  env: Env;
  db: Db;
  logger: Logger;
  sessionResolver: SessionResolver;
  /** Better Auth's toNodeHandler(auth); omitted in route-level tests. */
  authHandler?: RequestHandler;
  rateLimitStore: RateLimitStore;
  rateLimits?: RateLimitConfig;
  masterKey: Buffer;
  providerValidator: ProviderValidator;
  voiceProvider?: VoiceTokenProvider;
  /** Phase 7–9 services. Optional so route-level tests can omit them. */
  quota?: QuotaService;
  demoHistory?: DemoHistoryStore;
  emailSender?: EmailSender;
}

function defaultRateLimits(env: Env): RateLimitConfig {
  return {
    authIp: {
      limit: env.AUTH_IP_RATE_LIMIT_MAX,
      windowMs: env.AUTH_IP_RATE_LIMIT_WINDOW_MS,
    },
    chats: {
      limit: env.CHAT_USER_RATE_LIMIT_MAX,
      windowMs: env.CHAT_USER_RATE_LIMIT_WINDOW_MS,
    },
    settings: {
      limit: env.SETTINGS_USER_RATE_LIMIT_MAX,
      windowMs: env.SETTINGS_USER_RATE_LIMIT_WINDOW_MS,
    },
    usage: {
      limit: env.USAGE_USER_RATE_LIMIT_MAX,
      windowMs: env.USAGE_USER_RATE_LIMIT_WINDOW_MS,
    },
  };
}

export function createApp(dependencies: CreateAppDependencies): Express {
  const {
    env,
    db,
    logger,
    sessionResolver,
    authHandler,
    rateLimitStore,
    providerValidator,
    voiceProvider,
    masterKey,
    quota,
    demoHistory,
    emailSender,
  } = dependencies;
  const rateLimits = dependencies.rateLimits ?? defaultRateLimits(env);
  const app = express();

  app.disable('x-powered-by');
  app.set('json escape', true);
  if (env.TRUST_PROXY > 0) {
    app.set('trust proxy', env.TRUST_PROXY);
  }

  app.use(helmet({ crossOriginResourcePolicy: false }));
  app.use(
    cors({
      origin(origin, callback) {
        // Same-origin / non-browser requests have no Origin header.
        if (!origin || origin === env.WEB_ORIGIN) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      exposedHeaders: [
        'RateLimit-Limit',
        'RateLimit-Remaining',
        'RateLimit-Reset',
        'Retry-After',
        'x-request-id',
      ],
      maxAge: 600,
    }),
  );
  app.use(requestId());
  app.use((req, res, next) => {
    const startedAt = Date.now();
    res.on('finish', () => {
      logger.info('request_completed', {
        requestId: req.requestId,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Date.now() - startedAt,
        userId: req.user?.id,
      });
    });
    next();
  });

  // Better Auth must be mounted before express.json(): body parsers consume
  // the raw request stream it needs.
  if (authHandler) {
    const authIpLimiter = createRateLimiter({
      store: rateLimitStore,
      logger,
      name: 'auth-ip',
      limit: rateLimits.authIp.limit,
      windowMs: rateLimits.authIp.windowMs,
      identify: ipIdentifier,
    });
    // Phase 8: only new-account creation gets the stricter daily per-IP cap.
    // Sign in, verification and password reset keep the per-minute limit.
    const signupIpLimiter = createRateLimiter({
      store: rateLimitStore,
      logger,
      name: 'auth-signup-ip',
      limit: env.SIGNUP_IP_RATE_LIMIT_MAX,
      windowMs: env.SIGNUP_IP_RATE_LIMIT_WINDOW_MS,
      identify: ipIdentifier,
    });
    app.all(
      '/api/auth/*splat',
      authIpLimiter,
      (req, res, next) => {
        if (req.path.includes('/sign-up')) {
          signupIpLimiter(req, res, next);
          return;
        }
        next();
      },
      authHandler,
    );
  }

  const expectedOrigin = (() => {
    try {
      return new URL(env.WEB_ORIGIN).origin;
    } catch {
      return env.WEB_ORIGIN;
    }
  })();

  const mutatingMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

  app.use('/api', (req, _res, next) => {
    if (!mutatingMethods.has(req.method.toUpperCase())) {
      next();
      return;
    }
    if (req.path === '/auth' || req.path.startsWith('/auth/')) {
      next();
      return;
    }

    const origin = req.get('origin');
    if (origin !== undefined) {
      if (origin === expectedOrigin || origin === env.WEB_ORIGIN) {
        next();
        return;
      }
      next(AppError.forbidden('Invalid request origin.'));
      return;
    }

    const referer = req.get('referer');
    if (referer) {
      try {
        const refererOrigin = new URL(referer).origin;
        if (
          refererOrigin === expectedOrigin ||
          refererOrigin === env.WEB_ORIGIN
        ) {
          next();
          return;
        }
      } catch {
        // Malformed Referer fails closed below.
      }
    }

    next(AppError.forbidden('Invalid request origin.'));
  });

  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // Phase 10: test-only verification-link mailbox for Playwright. Never
  // mounted outside the test environment.
  if (env.NODE_ENV === 'test') {
    app.get('/api/test/last-email', (req, res) => {
      const to = typeof req.query.email === 'string' ? req.query.email : '';
      const message = getLastTestEmail(to);
      if (!message) {
        res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'No email for that address.' },
        });
        return;
      }
      res.json({
        to: message.to,
        subject: message.subject,
        text: message.text,
      });
    });
  }

  const auth = requireAuth(sessionResolver);

  const chatsLimiter = createRateLimiter({
    store: rateLimitStore,
    logger,
    name: 'chats',
    limit: rateLimits.chats.limit,
    windowMs: rateLimits.chats.windowMs,
    identify: userIdentifier,
  });
  const settingsLimiter = createRateLimiter({
    store: rateLimitStore,
    logger,
    name: 'settings',
    limit: rateLimits.settings.limit,
    windowMs: rateLimits.settings.windowMs,
    identify: userIdentifier,
  });
  const usageLimiter = createRateLimiter({
    store: rateLimitStore,
    logger,
    name: 'usage',
    limit: rateLimits.usage.limit,
    windowMs: rateLimits.usage.windowMs,
    identify: userIdentifier,
  });

  const documentLimits = rateLimits.documents ?? {
    limit: env.DOCUMENT_USER_RATE_LIMIT_MAX,
    windowMs: env.DOCUMENT_USER_RATE_LIMIT_WINDOW_MS,
  };
  const documentsLimiter = createRateLimiter({
    store: rateLimitStore,
    logger,
    name: 'documents',
    limit: documentLimits.limit,
    windowMs: documentLimits.windowMs,
    identify: userIdentifier,
  });
  const messagesLimiter = createRateLimiter({
    store: rateLimitStore,
    logger,
    name: 'messages',
    limit: rateLimits.chats.limit,
    windowMs: rateLimits.chats.windowMs,
    identify: userIdentifier,
  });
  // Phase 8: per-IP ceiling on LLM endpoints, independent of the per-user limit.
  const llmIpLimiter = createRateLimiter({
    store: rateLimitStore,
    logger,
    name: 'llm-ip',
    limit: LIMITS.IP_RATE_LIMIT_PER_MINUTE,
    windowMs: 60_000,
    identify: ipIdentifier,
  });

  const messagesRouter = createMessagesRouter(
    createDrizzleMessagesDeps({
      db,
      masterKey,
      embedder: new GeminiEmbedder({ taskType: 'RETRIEVAL_QUERY' }),
      freeTokensCap: env.FREE_TOKEN_CAP,
      quota,
      onAnswerComplete: async (context) => {
        await maybeSummarizeChat({
          db,
          provider: context.provider,
          apiKey: context.apiKey,
          model: context.model,
          providerId: context.providerId,
          userId: context.userId,
          chatId: context.chatId,
          keySource: context.keySource,
          quota,
          signal: context.signal,
        });
      },
    }),
  );
  const messagesVerified = requireVerified();
  // GET /api/chats/:id/messages is served by the chats router (user-scoped,
  // 404 for another user's chat). Only POST is forwarded to the streaming
  // router, so the two handlers never compete for the same request.
  app.use('/api/chats/:id/messages', (req, res, next) => {
    if (req.method !== 'POST') {
      next();
      return;
    }
    auth(req, res, (authError?: unknown) => {
      if (authError) {
        next(authError);
        return;
      }
      messagesVerified(req, res, (verifiedError?: unknown) => {
        if (verifiedError) {
          next(verifiedError);
          return;
        }
        llmIpLimiter(req, res, (ipError?: unknown) => {
          if (ipError) {
            next(ipError);
            return;
          }
          messagesLimiter(req, res, (limitError?: unknown) => {
            if (limitError) {
              next(limitError);
              return;
            }
            messagesRouter(req, res, next);
          });
        });
      });
    });
  });

  // Phase 7+: an explicit, user-clicked or explicitly requested web search.
  if (quota && env.WEB_SEARCH_ENABLED) {
    const webSearchDeps = {
      db: createDrizzleWebSearchDB(db),
      quota,
      resolveCredentials: createCredentialResolver({ db, env, masterKey }),
      getProvider,
      getUserTavilyKey: (userId: string) => getUserTavilyKey(db, masterKey, userId),
      getWebSearchUsage: (userId: string) => getWebSearchUsage(db, userId),
      createStrategy: ({
        providerId,
        provider,
        userTavilyApiKey,
      }: {
        providerId: string;
        provider: ReturnType<typeof getProvider>;
        userTavilyApiKey?: string;
      }) =>
        createWebSearchStrategy({
          provider,
          providerId,
          tavilyApiKey: env.TAVILY_API_KEY,
          userTavilyApiKey,
          tavilyMaxResults: env.TAVILY_MAX_RESULTS,
          searchTimeoutMs: env.SEARCH_TIMEOUT_MS,
        }),
    };
    app.use(
      '/api/messages',
      auth,
      requireVerified(),
      llmIpLimiter,
      messagesLimiter,
      createWebSearchRouter(webSearchDeps),
    );
    app.use(
      '/api/chats',
      (req, res, next) => {
        if (req.method !== 'POST' || !/\/web-search\/?$/.test(req.path)) {
          next();
          return;
        }
        auth(req, res, (authError?: unknown) => {
          if (authError) {
            next(authError);
            return;
          }
          messagesVerified(req, res, (verifiedError?: unknown) => {
            if (verifiedError) {
              next(verifiedError);
              return;
            }
            llmIpLimiter(req, res, (ipError?: unknown) => {
              if (ipError) {
                next(ipError);
                return;
              }
              messagesLimiter(req, res, (limitError?: unknown) => {
                if (limitError) {
                  next(limitError);
                  return;
                }
                createChatWebSearchRouter(webSearchDeps)(req, res, next);
              });
            });
          });
        });
      },
    );
  }

  // Uploads require a verified email (plan.md 15.1) and are capped per day.
  app.use(
    '/api/documents',
    auth,
    requireVerified(),
    documentsLimiter,
    createDocumentsRouter({ db, masterKey }),
  );

  app.use(
    '/api/chats',
    auth,
    chatsLimiter,
    createChatsRouter({ db, quota }),
  );
  app.use(
    '/api/bookmarks',
    auth,
    chatsLimiter,
    createBookmarksRouter({ db }),
  );
  app.use(
    '/api/settings',
    auth,
    settingsLimiter,
    createSettingsRouter({
      db,
      masterKey,
      providerValidator,
      voiceProvider,
      logger,
    }),
  );
  app.use(
    '/api/usage',
    auth,
    usageLimiter,
    createUsageRouter({
      db,
      freeTokensCap: env.FREE_TOKEN_CAP,
      quota,
      freeChatConfigured: hasUsableFreeChatKey(env),
    }),
  );
  app.use(
    '/api/web-search',
    auth,
    usageLimiter,
    createWebSearchUsageRouter({
      getWebSearchUsage: (userId: string) => getWebSearchUsage(db, userId),
    }),
  );
  app.use(
    '/api/voice',
    auth,
    requireVerified(),
    usageLimiter,
    createVoiceRouter({
      db,
      masterKey,
      serverApiKey: env.ASSEMBLYAI_API_KEY,
      freeSecondsCap: env.FREE_VOICE_SECONDS_CAP,
      voiceProvider,
    }),
  );

  app.use('/api/me', auth, createMeRouter({ db, emailSender }));

  // Phase 8: anonymous demo. No auth, no uploads, no BYOK, no persistence.
  if (quota && demoHistory) {
    const demoLimiter = createRateLimiter({
      store: rateLimitStore,
      logger,
      name: 'demo',
      limit: LIMITS.IP_RATE_LIMIT_PER_MINUTE,
      windowMs: 60_000,
      identify: ipIdentifier,
    });
    app.use(
      '/api/demo',
      demoLimiter,
      createDemoRouter({ db, env, quota, history: demoHistory }),
    );
  }

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}
