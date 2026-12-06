import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  globalUsageDaily,
  llmKeys,
  usageEvents,
  users,
} from '../../src/db/schema.js';
import { AppError } from '../../src/lib/errors.js';
import {
  MemoryQuotaStore,
  QuotaService,
} from '../../src/services/quota/index.js';
import { createTestDatabase, type TestDatabase } from '../helpers/testDb.js';
import { seedUser } from '../helpers/seed.js';

const FIXED_NOW = new Date('2026-12-06T12:00:00.000Z');

describe('QuotaService', () => {
  let database: TestDatabase;
  let store: MemoryQuotaStore;
  let quota: QuotaService;

  beforeAll(async () => {
    database = await createTestDatabase();
  });

  afterAll(async () => {
    await database.close();
  });

  beforeEach(() => {
    store = new MemoryQuotaStore();
    quota = new QuotaService(database.db, store, {
      freeQuestionsCap: 2,
      globalDailyCap: 3,
      demoDailyCap: 1,
      now: () => FIXED_NOW,
    });
  });

  it('reserves and commits a server question, updating counters', async () => {
    const user = await seedUser(database.db, { emailVerified: true });
    const reservation = await quota.reserve({
      userId: user.id,
      emailVerified: true,
      kind: 'question',
      keySource: 'server',
    });
    expect(reservation.isCharged).toBe(true);

    const [afterReserve] = await database.db
      .select()
      .from(users)
      .where(eq(users.id, user.id));
    expect(afterReserve?.freeQuestionsUsed).toBe(1);

    await reservation.commit({ provider: 'gemini', model: 'flash', tokensIn: 10, tokensOut: 5 });

    const events = await database.db
      .select()
      .from(usageEvents)
      .where(eq(usageEvents.userId, user.id));
    expect(events).toHaveLength(1);
    expect(events[0]?.kind).toBe('question');
    expect(events[0]?.tokensIn).toBe(10);

    const [daily] = await database.db
      .select()
      .from(globalUsageDaily)
      .where(eq(globalUsageDaily.day, '2026-12-06'));
    expect(daily?.questions).toBe(1);
    expect(daily?.tokens).toBe(15);
  });

  it('refunds a failed question for both the user and the global counter', async () => {
    const user = await seedUser(database.db, { emailVerified: true });
    const reservation = await quota.reserve({
      userId: user.id,
      emailVerified: true,
      kind: 'question',
      keySource: 'server',
    });
    await reservation.refund();

    const [afterRefund] = await database.db
      .select()
      .from(users)
      .where(eq(users.id, user.id));
    expect(afterRefund?.freeQuestionsUsed).toBe(0);

    // The next question still fits under the global cap.
    const second = await quota.reserve({
      userId: user.id,
      emailVerified: true,
      kind: 'question',
      keySource: 'server',
    });
    expect(second.isCharged).toBe(true);
  });

  it('never charges BYOK questions and ignores the global cap', async () => {
    const user = await seedUser(database.db, { emailVerified: true });
    await database.db.insert(llmKeys).values({
      userId: user.id,
      provider: 'openai',
      model: 'gpt-4.1-mini',
      keyCiphertext: Buffer.from('ciphertext'),
      keyIv: Buffer.alloc(12, 1),
      keyTag: Buffer.alloc(16, 2),
      keyLast4: '1234',
      isActive: true,
    });

    // Exhaust the global cap first.
    for (let i = 0; i < 3; i += 1) {
      const other = await seedUser(database.db, { emailVerified: true });
      const reservation = await quota.reserve({
        userId: other.id,
        emailVerified: true,
        kind: 'question',
        keySource: 'server',
      });
      await reservation.commit({});
    }

    const reservation = await quota.reserve({
      userId: user.id,
      emailVerified: true,
      kind: 'question',
      keySource: 'byok',
    });
    expect(reservation.isCharged).toBe(false);
    await reservation.commit({ provider: 'openai', model: 'gpt-4.1-mini' });

    const [after] = await database.db
      .select()
      .from(users)
      .where(eq(users.id, user.id));
    expect(after?.freeQuestionsUsed).toBe(0);
  });

  it('rejects when the per-user free cap is exhausted', async () => {
    const user = await seedUser(database.db, { emailVerified: true });
    for (let i = 0; i < 2; i += 1) {
      const reservation = await quota.reserve({
        userId: user.id,
        emailVerified: true,
        kind: 'question',
        keySource: 'server',
      });
      await reservation.commit({});
    }

    await expect(
      quota.reserve({
        userId: user.id,
        emailVerified: true,
        kind: 'question',
        keySource: 'server',
      }),
    ).rejects.toMatchObject({ code: 'QUOTA_EXHAUSTED_BYOK_REQUIRED' });
  });

  it('rejects when the global daily cap is reached', async () => {
    for (let i = 0; i < 3; i += 1) {
      const user = await seedUser(database.db, { emailVerified: true });
      const reservation = await quota.reserve({
        userId: user.id,
        emailVerified: true,
        kind: 'question',
        keySource: 'server',
      });
      await reservation.commit({});
    }

    const late = await seedUser(database.db, { emailVerified: true });
    await expect(
      quota.reserve({
        userId: late.id,
        emailVerified: true,
        kind: 'question',
        keySource: 'server',
      }),
    ).rejects.toMatchObject({ code: 'SERVER_BUSY_TRY_BYOK' });
  });

  it('enforces the demo per-IP cap and refunds failed demo questions', async () => {
    const first = await quota.reserve({
      anonId: 'anon-1',
      ip: '203.0.113.5',
      kind: 'question',
      keySource: 'demo',
    });
    await expect(
      quota.reserve({
        anonId: 'anon-1',
        ip: '203.0.113.5',
        kind: 'question',
        keySource: 'demo',
      }),
    ).rejects.toMatchObject({ code: 'DEMO_LIMIT_REACHED' });

    await first.refund();
    const retry = await quota.reserve({
      anonId: 'anon-1',
      ip: '203.0.113.5',
      kind: 'question',
      keySource: 'demo',
    });
    expect(retry.isCharged).toBe(true);
  });

  it('requires a verified email for free server questions', async () => {
    const user = await seedUser(database.db, { emailVerified: false });
    await expect(
      quota.reserve({
        userId: user.id,
        emailVerified: false,
        kind: 'question',
        keySource: 'server',
      }),
    ).rejects.toMatchObject({ code: 'EMAIL_NOT_VERIFIED' });
  });

  it('opens and resets the circuit breaker', async () => {
    expect(await quota.isCircuitOpen()).toBe(false);
    await quota.recordProviderRateLimit();
    await quota.recordProviderRateLimit();
    expect(await quota.isCircuitOpen()).toBe(false);
    await quota.recordProviderRateLimit();
    expect(await quota.isCircuitOpen()).toBe(true);

    await expect(
      quota.reserve({
        userId: (await seedUser(database.db)).id,
        emailVerified: true,
        kind: 'question',
        keySource: 'server',
      }),
    ).rejects.toMatchObject({ code: 'SERVER_BUSY_TRY_BYOK' });

    await quota.resetCircuit();
    expect(await quota.isCircuitOpen()).toBe(false);
  });

  it('holds one in-flight lock per user', async () => {
    expect(await quota.acquireInFlight('user-1')).toBe(true);
    expect(await quota.acquireInFlight('user-1')).toBe(false);
    await quota.releaseInFlight('user-1');
    expect(await quota.acquireInFlight('user-1')).toBe(true);
  });

  it('reports usage with question fields and BYOK status', async () => {
    const user = await seedUser(database.db, { emailVerified: true });
    await quota.reserve({
      userId: user.id,
      emailVerified: true,
      kind: 'question',
      keySource: 'server',
    });
    const usage = await quota.getUsageResponse(user.id, true, {
      freeTokensUsed: 100,
      freeTokensCap: 50_000,
      freeTokensRemaining: 49_900,
    });
    expect(usage.freeQuestionsUsed).toBe(1);
    expect(usage.freeQuestionsRemaining).toBe(1);
    expect(usage.freeQuestionsCap).toBe(2);
    expect(usage.hasByokKey).toBe(false);
    expect(usage.serverStatus).toBe('ok');
  });

  it('throws a stable error type', () => {
    expect(AppError.quotaExhausted()).toBeInstanceOf(AppError);
  });
});
