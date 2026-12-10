import 'dotenv/config';
import { toNodeHandler } from 'better-auth/node';
import { createAuth } from './auth/auth.js';
import { createEmailSender } from './auth/email.js';
import { createApp } from './app.js';
import { getEnv } from './config/env.js';
import { createDatabase, type Db } from './db/client.js';
import { createDevPgliteDatabase } from './db/pgliteDev.js';
import { createLogger } from './lib/logger.js';
import {
  createBetterAuthSessionResolver,
} from './middleware/auth.js';
import { createRateLimitStore } from './middleware/rateLimit.js';
import { parseMasterKey } from './services/keys.js';
import { createProviderValidator } from './services/providerValidation.js';
import { createQuotaStore } from './services/quota/store.js';
import { QuotaService } from './services/quota/quota.js';
import { createDemoHistoryStore } from './services/demo/history.js';
import { ensureDemoDocument } from './services/demo/document.js';
import {
  startIngestionWorkers,
  type IngestionWorkerHandle,
} from './services/ingest/worker.js';

async function main(): Promise<void> {
  const env = getEnv();
  const logger = createLogger({
    level: env.NODE_ENV === 'production' ? 'info' : 'debug',
  });

  const initialDb = createDatabase(env.DATABASE_URL);
  let db: Db = initialDb.db;
  let closeDb: () => Promise<void> = () => initialDb.pool.end();

  if (env.NODE_ENV === 'development') {
    try {
      await initialDb.pool.query('SELECT 1');
    } catch {
      await initialDb.pool.end().catch(() => {});
      const pglite = await createDevPgliteDatabase();
      db = pglite.db;
      closeDb = pglite.close;
      logger.warn('postgres_unavailable_using_pglite_dev', {
        dataDir: '.pglite-data',
      });
    }
  }
  const emailSender = createEmailSender({
    apiKey: env.RESEND_API_KEY,
    from: env.EMAIL_FROM,
  });
  const auth = createAuth({ db, env, emailSender, logger });
  const masterKey = parseMasterKey(env.KEY_ENCRYPTION_SECRET);
  const rateLimitStore = createRateLimitStore({
    redisUrl: env.REDIS_URL,
    logger,
  });
  const providerValidator = createProviderValidator({
    timeoutMs: env.PROVIDER_TIMEOUT_MS,
  });
  const quotaStore = createQuotaStore({
    redisUrl: env.REDIS_URL,
    logger,
  });
  const quota = new QuotaService(db, quotaStore, {
    globalDailyCap: env.GLOBAL_DAILY_QUESTION_CAP,
    demoDailyCap: env.DEMO_DAILY_CAP,
    circuitBreakerThreshold: env.CIRCUIT_BREAKER_THRESHOLD,
    circuitBreakerCooldownMs: env.CIRCUIT_BREAKER_COOLDOWN_MS,
    inflightTtlMs: env.INFLIGHT_LOCK_TTL_MS,
  });
  const demoHistory = createDemoHistoryStore({
    redisUrl: env.REDIS_URL,
    ttlSeconds: env.DEMO_HISTORY_TTL_SECONDS,
    logger,
  });

  const app = createApp({
    env,
    db,
    logger,
    sessionResolver: createBetterAuthSessionResolver(auth),
    authHandler: toNodeHandler(auth),
    rateLimitStore,
    rateLimits: {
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
      documents: {
        limit: env.DOCUMENT_USER_RATE_LIMIT_MAX,
        windowMs: env.DOCUMENT_USER_RATE_LIMIT_WINDOW_MS,
      },
    },
    masterKey,
    providerValidator,
    quota,
    demoHistory,
    emailSender,
  });

  if (env.DEMO_SEED_ENABLED) {
    try {
      await ensureDemoDocument(db);
      logger.info('demo_document_ready');
    } catch (error) {
      // The demo is optional; never block API startup on it.
      logger.warn('demo_document_seed_failed', {
        errorName: error instanceof Error ? error.name : 'UnknownError',
      });
    }
  }

  let ingestionWorker: IngestionWorkerHandle | undefined;
  try {
    ingestionWorker = await startIngestionWorkers({ db, logger, masterKey });
  } catch (error) {
    // The API still serves uploads and chat history if the worker cannot
    // start; the next boot retries the stuck documents.
    logger.error('ingestion_worker_start_failed', {
      errorName: error instanceof Error ? error.name : 'UnknownError',
    });
  }

  const server = app.listen(env.PORT, () => {
    logger.info('api_started', { port: env.PORT });
  });

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('api_shutdown', { signal });
    ingestionWorker?.stop();
    server.close();
    await quotaStore.close?.();
    await demoHistory.close?.();
    await rateLimitStore.close?.();
    await closeDb();
    process.exit(0);
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
}

main().catch((error: unknown) => {
  // Do not print environment values or request bodies.
  console.error(
    'API failed to start:',
    error instanceof Error ? error.message : 'Unknown error',
  );
  process.exitCode = 1;
});
