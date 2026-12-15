import { and, eq, ne } from 'drizzle-orm';
import { Router } from 'express';
import {
  LlmKeyRequestSchema,
  TavilyKeyRequestSchema,
  VoiceKeyRequestSchema,
  providerKeyBodySchema,
  providerKeyDeleteQuerySchema,
} from '@contexta/shared';
import { getEnv, isLocalLlmUrlsAllowed, type Env } from '../../config/env.js';
import type { Db } from '../../db/client.js';
import { providerKeys } from '../../db/schema.js';
import { AppError } from '../../lib/errors.js';
import { asyncHandler } from '../../lib/errors.js';
import type { Logger } from '../../lib/logger.js';
import { parseOrThrow } from '../../lib/validate.js';
import { getRequestUser } from '../../middleware/auth.js';
import {
  encryptProviderKey,
  keyAad,
} from '../../services/keys.js';
import {
  deleteLlmKeys,
  listLlmKeys,
  saveLlmKey,
} from '../../services/llm/keyStore.js';
import {
  MODEL_SUGGESTIONS,
  suggestedModels,
} from '../../services/llm/models.js';
import {
  assertSafeBaseUrl,
  createSafeFetch,
  UnsafeBaseUrlError,
} from '../../services/llm/ssrf.js';
import type { ProviderValidator } from '../../services/providerValidation.js';
import {
  ASSEMBLYAI_PROVIDER,
  AssemblyAIVoiceProvider,
  type VoiceTokenProvider,
} from '../../services/voice/index.js';
import {
  HttpTavilyKeyValidator,
  TAVILY_PROVIDER,
  type TavilyKeyValidator,
} from '../../services/search/index.js';

export interface SettingsRouterDependencies {
  db: Db;
  masterKey: Buffer;
  providerValidator: ProviderValidator;
  voiceProvider?: VoiceTokenProvider;
  tavilyValidator?: TavilyKeyValidator;
  logger?: Logger;
}

/**
 * A tiny read-only call to the user's endpoint proves the key and URL work
 * before we store them. 429 means the key was accepted but throttled.
 */
const safeEndpointFetch = createSafeFetch({
  allowInsecureLocalhost: () => isLocalLlmUrlsAllowed(getEnv()),
});

function resolveAllowLocalhostUrls(env: Env, logger?: Logger): boolean {
  if (!env.ALLOW_LOCAL_LLM_URLS) return false;
  if (env.NODE_ENV === 'production') {
    const fields = {
      setting: 'ALLOW_LOCAL_LLM_URLS',
      nodeEnv: env.NODE_ENV,
    };
    if (logger) {
      logger.warn(
        'ALLOW_LOCAL_LLM_URLS=true is ignored when NODE_ENV=production.',
        fields,
      );
    } else {
      console.warn(
        'ALLOW_LOCAL_LLM_URLS=true is ignored when NODE_ENV=production.',
        fields,
      );
    }
    return false;
  }
  return true;
}

async function validateCompatibleEndpoint(
  baseUrl: string,
  apiKey: string,
  timeoutMs: number,
  fetchFn: typeof fetch = safeEndpointFetch,
): Promise<void> {
  let response: Response;
  try {
    response = await fetchFn(`${baseUrl}/models`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      // Do not let a public URL redirect the server to a private address.
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error instanceof UnsafeBaseUrlError) {
      throw new AppError(400, 'VALIDATION_ERROR', error.message);
    }
    throw new AppError(
      400,
      'LLM_PROVIDER_DOWN',
      'Could not reach that endpoint. Check the base URL.',
    );
  }

  if (response.ok || response.status === 429) return;
  if (response.status === 401 || response.status === 403) {
    throw new AppError(
      400,
      'LLM_KEY_INVALID',
      'That endpoint rejected the API key.',
    );
  }
  if (response.status >= 500) {
    throw new AppError(
      400,
      'LLM_PROVIDER_DOWN',
      'That endpoint is unavailable right now.',
    );
  }
  throw new AppError(
    400,
    'LLM_KEY_INVALID',
    `The endpoint returned ${response.status}.`,
  );
}

export function createSettingsRouter({
  db,
  masterKey,
  providerValidator,
  voiceProvider,
  tavilyValidator,
  logger,
}: SettingsRouterDependencies): Router {
  const router = Router();
  resolveAllowLocalhostUrls(getEnv(), logger);
  const voiceValidator = voiceProvider ?? new AssemblyAIVoiceProvider({ timeoutMs: getEnv().PROVIDER_TIMEOUT_MS });
  const searchKeyValidator = tavilyValidator ?? new HttpTavilyKeyValidator({ timeoutMs: getEnv().PROVIDER_TIMEOUT_MS });

  // PUT /settings/provider-key — validate before persisting, then encrypt.
  router.put(
    '/provider-key',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const body = parseOrThrow(providerKeyBodySchema, req.body ?? {});

      await providerValidator.validate(body.provider, body.apiKey);

      const encrypted = encryptProviderKey(
        body.apiKey,
        masterKey,
        keyAad(user.id, body.provider),
      );

      await db
        .insert(providerKeys)
        .values({
          userId: user.id,
          provider: body.provider,
          ciphertext: encrypted.ciphertext,
          iv: encrypted.iv,
          authTag: encrypted.authTag,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [providerKeys.userId, providerKeys.provider],
          set: {
            ciphertext: encrypted.ciphertext,
            iv: encrypted.iv,
            authTag: encrypted.authTag,
            updatedAt: new Date(),
          },
        });

      res.status(204).send();
    }),
  );

  // GET /settings/provider-key — metadata only, never key material.
  router.get(
    '/provider-key',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const rows = await db
        .select({
          provider: providerKeys.provider,
          createdAt: providerKeys.createdAt,
        })
        .from(providerKeys)
        .where(
          and(
            eq(providerKeys.userId, user.id),
            ne(providerKeys.provider, ASSEMBLYAI_PROVIDER),
            ne(providerKeys.provider, TAVILY_PROVIDER),
          ),
        )
        .orderBy(providerKeys.createdAt);
      res.json({
        providers: rows.map((row) => ({
          provider: row.provider,
          createdAt: row.createdAt.toISOString(),
        })),
      });
    }),
  );

  // DELETE /settings/provider-key?provider=openai (omit to remove all)
  router.delete(
    '/provider-key',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const query = parseOrThrow(providerKeyDeleteQuerySchema, req.query ?? {});

      const where = query.provider
        ? and(
            eq(providerKeys.userId, user.id),
            eq(providerKeys.provider, query.provider),
          )
        : and(
            eq(providerKeys.userId, user.id),
            ne(providerKeys.provider, ASSEMBLYAI_PROVIDER),
            ne(providerKeys.provider, TAVILY_PROVIDER),
          );

      await db.delete(providerKeys).where(where);
      res.status(204).send();
    }),
  );

  // ── BYOK keys (`llm_keys`): any provider, optional custom base URL ──

  async function validateLlmKeyInput(body: {
    provider: 'gemini' | 'openai' | 'anthropic' | 'openai_compatible';
    apiKey: string;
    baseUrl?: string;
  }): Promise<string | undefined> {
    const env = getEnv();
    let baseUrl: string | undefined;
    if (body.provider === 'openai_compatible') {
      const allowInsecureLocalhost = resolveAllowLocalhostUrls(env, logger);
      try {
        baseUrl = await assertSafeBaseUrl(body.baseUrl!, {
          allowInsecureLocalhost,
        });
      } catch (error) {
        if (error instanceof UnsafeBaseUrlError) {
          throw new AppError(400, 'VALIDATION_ERROR', error.message);
        }
        throw error;
      }
      await validateCompatibleEndpoint(
        baseUrl,
        body.apiKey,
        env.PROVIDER_TIMEOUT_MS,
      );
      return baseUrl;
    }

    try {
      await providerValidator.validate(body.provider, body.apiKey);
    } catch (error) {
      if (error instanceof AppError && error.code === 'PROVIDER_KEY_INVALID') {
        throw new AppError(400, 'LLM_KEY_INVALID', error.message);
      }
      if (error instanceof AppError && error.code === 'PROVIDER_UNAVAILABLE') {
        throw new AppError(400, 'LLM_PROVIDER_DOWN', error.message);
      }
      throw error;
    }
    return undefined;
  }

  // Validate without saving. The UI's "Test key" button uses this.
  router.post(
    '/llm-key/test',
    asyncHandler(async (req, res) => {
      getRequestUser(req);
      const body = parseOrThrow(LlmKeyRequestSchema, req.body ?? {});
      await validateLlmKeyInput(body);
      res.json({ ok: true });
    }),
  );

  router.put(
    '/llm-key',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const body = parseOrThrow(LlmKeyRequestSchema, req.body ?? {});
      const baseUrl = await validateLlmKeyInput(body);

      const saved = await saveLlmKey(db, masterKey, user.id, {
        provider: body.provider,
        model: body.model,
        apiKey: body.apiKey,
        baseUrl,
      });

      res.status(201).json({
        key: {
          provider: saved.provider,
          model: saved.model,
          baseUrl: saved.baseUrl,
          keyLast4: saved.keyLast4,
          createdAt: saved.createdAt.toISOString(),
          lastUsedAt: saved.lastUsedAt?.toISOString() ?? null,
        },
      });
    }),
  );

  router.get(
    '/llm-key',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const keys = await listLlmKeys(db, user.id);
      res.json({
        keys: keys.map((key) => ({
          provider: key.provider,
          model: key.model,
          baseUrl: key.baseUrl,
          keyLast4: key.keyLast4,
          createdAt: key.createdAt.toISOString(),
          lastUsedAt: key.lastUsedAt?.toISOString() ?? null,
        })),
        suggestions: MODEL_SUGGESTIONS,
      });
    }),
  );

  router.delete(
    '/llm-key',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      await deleteLlmKeys(db, user.id);
      res.status(204).send();
    }),
  );

  router.get(
    '/llm-models',
    asyncHandler(async (req, res) => {
      const provider = String(req.query.provider ?? 'gemini');
      res.json({
        models:
          provider in MODEL_SUGGESTIONS
            ? suggestedModels(provider as keyof typeof MODEL_SUGGESTIONS)
            : [],
      });
    }),
  );

  // ── Voice BYOK (AssemblyAI) ──

  router.get(
    '/voice-key',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const rows = await db
        .select({ createdAt: providerKeys.createdAt })
        .from(providerKeys)
        .where(
          and(
            eq(providerKeys.userId, user.id),
            eq(providerKeys.provider, ASSEMBLYAI_PROVIDER),
          ),
        )
        .limit(1);
      const row = rows[0];
      res.json({
        configured: Boolean(row),
        createdAt: row ? row.createdAt.toISOString() : null,
      });
    }),
  );

  router.put(
    '/voice-key',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const body = parseOrThrow(VoiceKeyRequestSchema, req.body ?? {});

      await voiceValidator.validateKey(body.apiKey);

      const encrypted = encryptProviderKey(
        body.apiKey,
        masterKey,
        keyAad(user.id, ASSEMBLYAI_PROVIDER),
      );
      const now = new Date();
      await db
        .insert(providerKeys)
        .values({
          userId: user.id,
          provider: ASSEMBLYAI_PROVIDER,
          ciphertext: encrypted.ciphertext,
          iv: encrypted.iv,
          authTag: encrypted.authTag,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [providerKeys.userId, providerKeys.provider],
          set: {
            ciphertext: encrypted.ciphertext,
            iv: encrypted.iv,
            authTag: encrypted.authTag,
            updatedAt: now,
          },
        });

      res.status(201).json({
        configured: true,
        createdAt: now.toISOString(),
      });
    }),
  );

  router.delete(
    '/voice-key',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      await db
        .delete(providerKeys)
        .where(
          and(
            eq(providerKeys.userId, user.id),
            eq(providerKeys.provider, ASSEMBLYAI_PROVIDER),
          ),
        );
      res.status(204).send();
    }),
  );

  // ── Web Search BYOK (Tavily) ──

  router.get(
    '/web-search-key',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const rows = await db
        .select({ createdAt: providerKeys.createdAt })
        .from(providerKeys)
        .where(
          and(
            eq(providerKeys.userId, user.id),
            eq(providerKeys.provider, TAVILY_PROVIDER),
          ),
        )
        .limit(1);
      const row = rows[0];
      res.json({
        configured: Boolean(row),
        createdAt: row ? row.createdAt.toISOString() : null,
      });
    }),
  );

  router.put(
    '/web-search-key',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      const body = parseOrThrow(TavilyKeyRequestSchema, req.body ?? {});

      await searchKeyValidator.validateKey(body.apiKey);

      const encrypted = encryptProviderKey(
        body.apiKey,
        masterKey,
        keyAad(user.id, TAVILY_PROVIDER),
      );
      const now = new Date();
      await db
        .insert(providerKeys)
        .values({
          userId: user.id,
          provider: TAVILY_PROVIDER,
          ciphertext: encrypted.ciphertext,
          iv: encrypted.iv,
          authTag: encrypted.authTag,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [providerKeys.userId, providerKeys.provider],
          set: {
            ciphertext: encrypted.ciphertext,
            iv: encrypted.iv,
            authTag: encrypted.authTag,
            updatedAt: now,
          },
        });

      res.status(201).json({
        configured: true,
        createdAt: now.toISOString(),
      });
    }),
  );

  router.delete(
    '/web-search-key',
    asyncHandler(async (req, res) => {
      const user = getRequestUser(req);
      await db
        .delete(providerKeys)
        .where(
          and(
            eq(providerKeys.userId, user.id),
            eq(providerKeys.provider, TAVILY_PROVIDER),
          ),
        );
      res.status(204).send();
    }),
  );

  // Guard against accidental plaintext exposure if a future field is added.
  router.use((_req, _res, next) => {
    next(AppError.notFound());
  });

  return router;
}
