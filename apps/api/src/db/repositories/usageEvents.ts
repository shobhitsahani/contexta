import { and, eq, gte, sql } from "drizzle-orm";
import type { Db } from "../client.js";
import { globalUsageDaily, usageEvents } from "../schema.js";

/**
 * Usage bookkeeping for quotas and reporting.
 *
 * `usage` (per user, one row) is the budget counter used at request time.
 * These helpers are the append-only history and the daily server-key counter
 * that the global cap needs. They never mutate the per-user budget.
 */

export type UsageKind =
  | "question"
  | "web_search"
  | "summary"
  | "ingest_vision";

export type UsageKeySource = "server" | "byok" | "demo";

export interface UsageEventInput {
  userId?: string | null;
  anonId?: string | null;
  kind: UsageKind;
  provider?: string | null;
  model?: string | null;
  tokensIn?: number | null;
  tokensOut?: number | null;
  keySource?: UsageKeySource | null;
}

export interface DailyUsage {
  day: string;
  questions: number;
  tokens: number;
}

/** Appends one usage event. Never throws for missing optional fields. */
export async function recordUsageEvent(
  db: Db,
  input: UsageEventInput,
): Promise<void> {
  await db.insert(usageEvents).values({
    userId: input.userId ?? null,
    anonId: input.anonId ?? null,
    kind: input.kind,
    provider: input.provider ?? null,
    model: input.model ?? null,
    tokensIn: input.tokensIn ?? null,
    tokensOut: input.tokensOut ?? null,
    keySource: input.keySource ?? null,
  });
}

/** Counts completed questions for a user, optionally since a timestamp. */
export async function countQuestionsForUser(
  db: Db,
  userId: string,
  since?: Date,
): Promise<number> {
  const filters = [
    eq(usageEvents.userId, userId),
    eq(usageEvents.kind, "question"),
  ];
  if (since) {
    filters.push(gte(usageEvents.createdAt, since));
  }

  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(usageEvents)
    .where(and(...filters));

  return row?.count ?? 0;
}

/**
 * Atomically adds to the daily server-key counter and returns the new totals.
 * A single upsert keeps concurrent requests from losing increments.
 */
export async function incrementGlobalDaily(
  db: Db,
  day: string,
  delta: { questions?: number; tokens?: number },
): Promise<DailyUsage> {
  const questions = delta.questions ?? 0;
  const tokens = delta.tokens ?? 0;

  const [row] = await db
    .insert(globalUsageDaily)
    .values({ day, questions, tokens })
    .onConflictDoUpdate({
      target: globalUsageDaily.day,
      set: {
        questions: sql`${globalUsageDaily.questions} + ${questions}`,
        tokens: sql`${globalUsageDaily.tokens} + ${tokens}`,
        updatedAt: new Date(),
      },
    })
    .returning({
      questions: globalUsageDaily.questions,
      tokens: globalUsageDaily.tokens,
    });

  return { day, questions: row?.questions ?? 0, tokens: row?.tokens ?? 0 };
}

/** Reads one day's counter, or null when nothing has been recorded. */
export async function getGlobalDaily(
  db: Db,
  day: string,
): Promise<DailyUsage | null> {
  const [row] = await db
    .select({
      questions: globalUsageDaily.questions,
      tokens: globalUsageDaily.tokens,
    })
    .from(globalUsageDaily)
    .where(eq(globalUsageDaily.day, day))
    .limit(1);

  return row ? { day, questions: row.questions, tokens: row.tokens } : null;
}

/** Lists daily counters in an inclusive ISO-date range, oldest first. */
export async function listUsageByDay(
  db: Db,
  from: string,
  to: string,
): Promise<DailyUsage[]> {
  const rows = await db
    .select({
      day: globalUsageDaily.day,
      questions: globalUsageDaily.questions,
      tokens: globalUsageDaily.tokens,
    })
    .from(globalUsageDaily)
    .where(
      and(gte(globalUsageDaily.day, from), sql`${globalUsageDaily.day} <= ${to}`),
    )
    .orderBy(globalUsageDaily.day);

  return rows;
}
