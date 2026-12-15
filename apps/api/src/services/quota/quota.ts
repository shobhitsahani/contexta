import { and, eq, ne, sql } from 'drizzle-orm';
import type { UsageResponse } from '@contexta/shared';
import { LIMITS } from '@contexta/shared';
import type { Db } from '../../db/client.js';
import {
  globalUsageDaily,
  llmKeys,
  providerKeys,
  usageEvents,
  users,
} from '../../db/schema.js';
import { AppError } from '../../lib/errors.js';
import { ASSEMBLYAI_PROVIDER } from '../voice/assemblyai.js';
import { TAVILY_PROVIDER } from '../search/tavilyKey.js';
import type { QuotaStore } from './store.js';

export type KeySource = 'server' | 'byok' | 'demo';
export type UsageKind = 'question' | 'web_search' | 'summary' | 'ingest_vision';

export interface QuotaServiceOptions {
  freeQuestionsCap?: number;
  globalDailyCap: number;
  demoDailyCap?: number;
  circuitBreakerThreshold?: number;
  circuitBreakerCooldownMs?: number;
  inflightTtlMs?: number;
  now?: () => Date;
}

export interface QuotaStatus {
  freeQuestionsUsed: number;
  freeQuestionsRemaining: number;
  freeQuestionsCap: number;
  hasByokKey: boolean;
  serverStatus: 'ok' | 'busy';
}

export interface ReservationInput {
  userId?: string | null;
  anonId?: string | null;
  ip?: string | null;
  emailVerified?: boolean;
  kind: UsageKind;
  keySource: KeySource;
  provider?: string | null;
  model?: string | null;
}

export interface ReservationUsage {
  provider?: string | null;
  model?: string | null;
  tokensIn?: number;
  tokensOut?: number;
}

/**
 * One question/web-search reservation. `commit` records the usage event,
 * `refund` gives the quota back when the model call failed before answering.
 */
export class QuotaReservation {
  private settled = false;
  private readonly service: QuotaService;

  constructor(
    service: QuotaService,
    private readonly input: ReservationInput,
    private readonly charged: boolean,
  ) {
    this.service = service;
  }

  get isCharged(): boolean {
    return this.charged;
  }

  async commit(usage: ReservationUsage = {}): Promise<void> {
    if (this.settled) return;
    this.settled = true;
    await this.service.recordUsage(this.input, usage, true);
  }

  async refund(): Promise<void> {
    if (this.settled) return;
    this.settled = true;
    if (this.charged) {
      await this.service.refund(this.input);
    }
  }
}

function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Question-based free tier plus the global server-key cap.
 *
 * Rules:
 * - A user with an active BYOK key never touches the free counters or the
 *   global cap.
 * - A free question is reserved before the model call and refunded if the
 *   stream fails before producing an answer.
 * - The global cap is a Redis counter; the database daily row is for reports.
 */
export class QuotaService {
  readonly freeQuestionsCap: number;
  readonly globalDailyCap: number;
  readonly demoDailyCap: number;
  private readonly circuitThreshold: number;
  private readonly circuitCooldownMs: number;
  private readonly inflightTtlMs: number;
  private readonly now: () => Date;

  constructor(
    private readonly db: Db,
    private readonly store: QuotaStore,
    options: QuotaServiceOptions,
  ) {
    this.freeQuestionsCap =
      options.freeQuestionsCap ?? LIMITS.FREE_QUESTIONS_PER_USER;
    this.globalDailyCap = options.globalDailyCap;
    this.demoDailyCap = options.demoDailyCap ?? 50;
    this.circuitThreshold = options.circuitBreakerThreshold ?? 3;
    this.circuitCooldownMs = options.circuitBreakerCooldownMs ?? 60_000;
    this.inflightTtlMs = options.inflightTtlMs ?? 120_000;
    this.now = options.now ?? (() => new Date());
  }

  private globalKey(): string {
    return `quota:global:${utcDay(this.now())}`;
  }

  private demoKey(ip: string): string {
    return `quota:demo:${ip}:${utcDay(this.now())}`;
  }

  private circuitOpenKey(): string {
    return 'quota:circuit:open';
  }

  private circuitCountKey(): string {
    return 'quota:circuit:count';
  }

  async hasByokKey(userId: string): Promise<boolean> {
    const [legacy, current] = await Promise.all([
      this.db
        .select({ id: providerKeys.id })
        .from(providerKeys)
        .where(
          and(
            eq(providerKeys.userId, userId),
            ne(providerKeys.provider, ASSEMBLYAI_PROVIDER),
            ne(providerKeys.provider, TAVILY_PROVIDER),
          ),
        )
        .limit(1),
      this.db
        .select({ id: llmKeys.id })
        .from(llmKeys)
        .where(and(eq(llmKeys.userId, userId), eq(llmKeys.isActive, true)))
        .limit(1),
    ]);
    return legacy.length > 0 || current.length > 0;
  }

  async isCircuitOpen(): Promise<boolean> {
    return (await this.store.get(this.circuitOpenKey())) !== null;
  }

  async recordProviderRateLimit(): Promise<void> {
    const count = await this.store.increment(
      this.circuitCountKey(),
      this.circuitCooldownMs,
    );
    if (count >= this.circuitThreshold) {
      await this.store.set(
        this.circuitOpenKey(),
        1,
        this.circuitCooldownMs,
      );
    }
  }

  async resetCircuit(): Promise<void> {
    await this.store.delete(this.circuitOpenKey());
    await this.store.delete(this.circuitCountKey());
  }

  async acquireInFlight(userId: string): Promise<boolean> {
    return this.store.acquireLock(`quota:inflight:${userId}`, this.inflightTtlMs);
  }

  async releaseInFlight(userId: string): Promise<void> {
    await this.store.releaseLock(`quota:inflight:${userId}`);
  }

  async getDemoStatus(ip: string): Promise<{
    used: number;
    remaining: number;
    cap: number;
  }> {
    const used = (await this.store.get(this.demoKey(ip))) ?? 0;
    return {
      used,
      remaining: Math.max(0, this.demoDailyCap - used),
      cap: this.demoDailyCap,
    };
  }

  async getStatus(userId: string, _emailVerified: boolean): Promise<QuotaStatus> {
    const [rows, hasByokKey, circuitOpen] = await Promise.all([
      this.db
        .select({ used: users.freeQuestionsUsed })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1),
      this.hasByokKey(userId),
      this.isCircuitOpen(),
    ]);
    const used = rows[0]?.used ?? 0;
    const remaining = hasByokKey
      ? this.freeQuestionsCap
      : Math.max(0, this.freeQuestionsCap - used);
    return {
      freeQuestionsUsed: used,
      freeQuestionsRemaining: remaining,
      freeQuestionsCap: this.freeQuestionsCap,
      hasByokKey,
      serverStatus: circuitOpen ? 'busy' : 'ok',
    };
  }

  async getUsageResponse(
    userId: string,
    emailVerified: boolean,
    tokenUsage: {
      freeTokensUsed: number;
      freeTokensCap: number;
      freeTokensRemaining: number;
    },
  ): Promise<UsageResponse> {
    const status = await this.getStatus(userId, emailVerified);
    return {
      ...tokenUsage,
      hasOwnKey: status.hasByokKey,
      emailVerified,
      freeTierEligible: emailVerified,
      keyRequired:
        !status.hasByokKey &&
        (!emailVerified || status.freeQuestionsRemaining === 0),
      freeQuestionsUsed: status.freeQuestionsUsed,
      freeQuestionsRemaining: status.freeQuestionsRemaining,
      freeQuestionsCap: status.freeQuestionsCap,
      hasByokKey: status.hasByokKey,
      serverStatus: status.serverStatus,
    };
  }

  /**
   * Reserve one question/web-search. Throws a stable AppError when the
   * user or the server cannot afford it. BYOK is never capped.
   */
  async reserve(input: ReservationInput): Promise<QuotaReservation> {
    if (input.keySource === 'byok') {
      return new QuotaReservation(this, input, false);
    }

    if (input.keySource === 'server' && !input.emailVerified) {
      throw AppError.emailNotVerified();
    }

    if (await this.isCircuitOpen()) {
      throw AppError.serverBusy();
    }

    if (input.keySource === 'demo') {
      if (!input.ip) throw AppError.demoSessionRequired();
      const demoCount = await this.store.increment(
        this.demoKey(input.ip),
        24 * 60 * 60 * 1000,
      );
      if (demoCount > this.demoDailyCap) {
        await this.store.decrement(this.demoKey(input.ip));
        throw AppError.demoLimitReached();
      }
    }

    const globalCount = await this.store.increment(
      this.globalKey(),
      24 * 60 * 60 * 1000,
    );
    if (this.globalDailyCap > 0 && globalCount > this.globalDailyCap) {
      await this.store.decrement(this.globalKey());
      throw AppError.serverBusy();
    }

    if (input.keySource === 'server') {
      if (!input.userId) throw AppError.unauthorized();
      const rows = await this.db
        .update(users)
        .set({
          freeQuestionsUsed: sql`${users.freeQuestionsUsed} + 1`,
        })
        .where(
          and(
            eq(users.id, input.userId),
            sql`${users.freeQuestionsUsed} < ${this.freeQuestionsCap}`,
          ),
        )
        .returning({ used: users.freeQuestionsUsed });
      if (rows.length === 0) {
        await this.store.decrement(this.globalKey());
        throw AppError.quotaExhausted();
      }
    }

    return new QuotaReservation(this, input, true);
  }

  /** Record work that is not charged as a free question (BYOK, summaries). */
  async recordUsageEvent(
    input: ReservationInput,
    usage: ReservationUsage = {},
  ): Promise<void> {
    await this.recordUsage(input, usage, false);
  }

  /** Internal: used by {@link QuotaReservation}; not part of the route-facing API. */
  async recordUsage(
    input: ReservationInput,
    usage: ReservationUsage,
    countQuestion: boolean,
  ): Promise<void> {
    await this.db.insert(usageEvents).values({
      userId: input.userId ?? null,
      anonId: input.anonId ?? null,
      kind: input.kind,
      provider: usage.provider ?? input.provider ?? null,
      model: usage.model ?? input.model ?? null,
      tokensIn: usage.tokensIn ?? 0,
      tokensOut: usage.tokensOut ?? 0,
      keySource: input.keySource,
    });

    if (input.keySource === 'byok') return;

    const tokens = (usage.tokensIn ?? 0) + (usage.tokensOut ?? 0);
    const day = utcDay(this.now());
    await this.db
      .insert(globalUsageDaily)
      .values({
        day,
        questions: countQuestion ? 1 : 0,
        tokens,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: globalUsageDaily.day,
        set: {
          questions: sql`${globalUsageDaily.questions} + ${countQuestion ? 1 : 0}`,
          tokens: sql`${globalUsageDaily.tokens} + ${tokens}`,
          updatedAt: new Date(),
        },
      });
  }

  async refund(input: ReservationInput): Promise<void> {
    await this.store.decrement(this.globalKey());
    if (input.keySource === 'demo' && input.ip) {
      await this.store.decrement(this.demoKey(input.ip));
    }
    if (input.keySource === 'server' && input.userId) {
      await this.db
        .update(users)
        .set({
          freeQuestionsUsed: sql`GREATEST(0, ${users.freeQuestionsUsed} - 1)`,
        })
        .where(eq(users.id, input.userId));
    }
  }
}
