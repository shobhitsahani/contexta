import { DEFAULT_MODELS } from '@contexta/shared';
import { z } from 'zod';

/** Empty dotenv values (`KEY=`) count as unset, not as a usable empty key. */
const emptyStringToUndefined = (value: unknown): unknown =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const parseStrictBoolean = (value: unknown): unknown => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const trimmed = value.trim().toLowerCase();
    if (trimmed === 'true') return true;
    if (trimmed === 'false' || trimmed === '') return false;
  }
  return value;
};

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(3001),
  DATABASE_URL: z.string().default('postgresql://localhost:5432/contexta'),

  // Better Auth
  BETTER_AUTH_URL: z.string().url().default('http://localhost:3001'),
  BETTER_AUTH_SECRET: z
    .string()
    .min(32)
    .default('dev-only-better-auth-secret-change-me'),
  WEB_ORIGIN: z.string().url().default('http://localhost:3000'),

  // Google OAuth (optional in local dev)
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),

  // Email (Resend)
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default('Contexta <onboarding@resend.dev>'),

  // Redis rate limits (in-memory fallback when absent)
  REDIS_URL: z.string().optional(),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),

  // Provider key validation
  PROVIDER_TIMEOUT_MS: z.coerce.number().int().positive().default(8000),
  ALLOW_LOCAL_LLM_URLS: z.preprocess(
    parseStrictBoolean,
    z.boolean().default(false),
  ),
  OPENAI_DEFAULT_MODEL: z.string().default(DEFAULT_MODELS.openai),
  ANTHROPIC_DEFAULT_MODEL: z.string().default(DEFAULT_MODELS.anthropic),
  GEMINI_DEFAULT_MODEL: z.string().default(DEFAULT_MODELS.gemini),

  // Rate limit defaults
  AUTH_IP_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30),
  AUTH_IP_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  /** New accounts allowed per IP per day (Phase 8 abuse protection). */
  SIGNUP_IP_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(5),
  SIGNUP_IP_RATE_LIMIT_WINDOW_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(86_400_000),
  CHAT_USER_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
  CHAT_USER_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  SETTINGS_USER_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  SETTINGS_USER_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  USAGE_USER_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(60),
  USAGE_USER_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  DOCUMENT_USER_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30),
  DOCUMENT_USER_RATE_LIMIT_WINDOW_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(86_400_000),

  // Embedding
  EMBEDDING_API_KEY: z.preprocess(
    emptyStringToUndefined,
    z.string().trim().default('test-key'),
  ),
  EMBEDDING_MODEL: z.preprocess(
    emptyStringToUndefined,
    z.string().trim().default(DEFAULT_MODELS.embedding),
  ),
  EMBEDDING_DIMENSIONS: z.coerce.number().default(768),

  // Free-tier chat
  FREE_CHAT_API_KEY: z.preprocess(
    emptyStringToUndefined,
    z.string().trim().default('test-key'),
  ),
  FREE_CHAT_MODEL: z.string().default(DEFAULT_MODELS.gemini),
  FREE_CHAT_PROVIDER: z.enum(['gemini', 'openai', 'anthropic']).default('gemini'),

  // Token budget
  FREE_TOKEN_CAP: z.coerce.number().default(50000),
  /** Free voice dictation seconds per user before AssemblyAI BYOK is required. */
  FREE_VOICE_SECONDS_CAP: z.coerce.number().int().nonnegative().default(180),
  ASSEMBLYAI_API_KEY: z.preprocess(
    emptyStringToUndefined,
    z.string().trim().optional(),
  ),

  // Plan v2: full-context chat, vision ingestion, BYOK
  /** 1 = send all pages of the chat's documents; 0 = vector retrieval. */
  FULL_CONTEXT_CHAT: z.enum(['0', '1']).default('1'),
  SERVER_GEMINI_API_KEY: z.preprocess(
    emptyStringToUndefined,
    z.string().trim().optional(),
  ),
  SERVER_GEMINI_MODEL: z.string().default(DEFAULT_MODELS.gemini),
  TAVILY_API_KEY: z.string().optional(),
  /** Set by the owner after checking AI Studio. Never guessed in code. */
  /** 1 = deterministic mock LLM; tests and CI never touch the network. */
  LLM_MOCK: z.enum(['0', '1']).default('0'),
  OCR_ENGINE: z.enum(['tesseract', 'off']).default('tesseract'),
  OCR_LANG: z.string().default('eng'),

  // Phase 8: question quota and abuse protection.
  // 0 disables the global cap locally; production requires a real value.
  GLOBAL_DAILY_QUESTION_CAP: z.coerce.number().int().nonnegative().default(0),
  /** Per-IP demo questions per day. Matches LIMITS.DEMO_QUESTIONS_PER_IP_PER_DAY. */
  DEMO_DAILY_CAP: z.coerce.number().int().nonnegative().default(5),
  DEMO_HISTORY_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
  DEMO_SEED_ENABLED: z.coerce.boolean().default(true),
  CIRCUIT_BREAKER_THRESHOLD: z.coerce.number().int().positive().default(3),
  CIRCUIT_BREAKER_COOLDOWN_MS: z.coerce.number().int().positive().default(60_000),
  INFLIGHT_LOCK_TTL_MS: z.coerce.number().int().positive().default(120_000),

  // Phase 7: web search
  WEB_SEARCH_ENABLED: z.coerce.boolean().default(true),
  TAVILY_MAX_RESULTS: z.coerce.number().int().min(1).max(10).default(5),
  SEARCH_TIMEOUT_MS: z.coerce.number().int().positive().default(20_000),

  // Key encryption
  KEY_ENCRYPTION_SECRET: z.string().min(32).default('a'.repeat(32)),

  // Vector store (Option A: Pinecone vectors + Postgres chunk text)
  VECTOR_STORE: z.enum(['pgvector', 'pinecone']).default('pgvector'),
  PINECONE_API_KEY: z.preprocess(
    emptyStringToUndefined,
    z.string().trim().optional(),
  ),
  PINECONE_INDEX: z.preprocess(
    emptyStringToUndefined,
    z.string().trim().optional(),
  ),

  // Retrieval defaults
  DEFAULT_TOP_K: z.coerce.number().default(8),
  DEFAULT_SCORE_THRESHOLD: z.coerce.number().default(0.3),
  HYBRID_SEARCH_ENABLED: z.coerce.boolean().default(true),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Whether the server free-tier chat key can actually authenticate.
 * Mock mode needs no key; the placeholder default only counts in tests,
 * where fake providers ignore it. Sending an empty/placeholder key to a
 * real provider surfaces as a misleading "your API key is invalid" error.
 */
export function hasUsableFreeChatKey(env: Env): boolean {
  if (env.LLM_MOCK === '1') return true;
  const key = env.FREE_CHAT_API_KEY?.trim() ?? '';
  if (!key) return false;
  return key !== 'test-key' || env.NODE_ENV === 'test';
}

/** Localhost BYOK URLs are opt-in and strictly forbidden in production. */
export function isLocalLlmUrlsAllowed(env: Env): boolean {
  return Boolean(env.ALLOW_LOCAL_LLM_URLS && env.NODE_ENV !== 'production');
}

let _env: Env | undefined;

function assertProductionSecrets(env: Env): void {
  if (env.NODE_ENV !== 'production') return;
  if (!process.env.BETTER_AUTH_SECRET) {
    throw new Error('BETTER_AUTH_SECRET is required in production');
  }
  if (!process.env.KEY_ENCRYPTION_SECRET) {
    throw new Error('KEY_ENCRYPTION_SECRET is required in production');
  }
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required in production');
  }
  if (!env.GLOBAL_DAILY_QUESTION_CAP) {
    throw new Error(
      'GLOBAL_DAILY_QUESTION_CAP is required in production (set it below the provider free-tier daily limit)',
    );
  }
  const hasGoogleId = Boolean(env.GOOGLE_CLIENT_ID);
  const hasGoogleSecret = Boolean(env.GOOGLE_CLIENT_SECRET);
  if (hasGoogleId !== hasGoogleSecret) {
    throw new Error(
      'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set together',
    );
  }
  if (
    env.VECTOR_STORE === 'pinecone' &&
    (!env.PINECONE_API_KEY || !env.PINECONE_INDEX)
  ) {
    throw new Error(
      'PINECONE_API_KEY and PINECONE_INDEX are required when VECTOR_STORE=pinecone',
    );
  }
}

export function getEnv(): Env {
  if (!_env) {
    _env = envSchema.parse(process.env);
    assertProductionSecrets(_env);
  }
  return _env;
}

/** Override env for testing */
export function setEnv(partial?: Partial<Env>): void {
  if (partial === undefined) {
    _env = undefined;
    return;
  }
  _env = envSchema.parse({ ...getEnv(), ...partial });
}

export function resetEnv(): void {
  _env = undefined;
}
