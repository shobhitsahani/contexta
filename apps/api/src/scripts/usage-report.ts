import 'dotenv/config';
import { desc, gte } from 'drizzle-orm';
import { getEnv } from '../config/env.js';
import { createDatabase } from '../db/client.js';
import { globalUsageDaily, usageEvents } from '../db/schema.js';

/**
 * Prints the server-key spend for the last N days plus a per-kind breakdown.
 *
 * Usage: pnpm --filter @contexta/api usage:report [days]
 */
async function main(): Promise<void> {
  const days = Math.max(1, Number(process.argv[2]) || 30);
  const env = getEnv();
  const { db, pool } = createDatabase(env.DATABASE_URL);
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  try {
    const [daily, events] = await Promise.all([
      db
        .select()
        .from(globalUsageDaily)
        .orderBy(desc(globalUsageDaily.day))
        .limit(days),
      db
        .select({
          kind: usageEvents.kind,
          provider: usageEvents.provider,
          keySource: usageEvents.keySource,
          tokensIn: usageEvents.tokensIn,
          tokensOut: usageEvents.tokensOut,
        })
        .from(usageEvents)
        .where(gte(usageEvents.createdAt, since)),
    ]);

    console.log(`Server-key usage, last ${days} day(s)`);
    console.log('day         questions   tokens');
    for (const row of daily) {
      console.log(
        `${row.day}  ${String(row.questions).padStart(9)}  ${String(row.tokens).padStart(8)}`,
      );
    }
    if (daily.length === 0) console.log('(no rows)');

    const groups = new Map<
      string,
      { events: number; tokensIn: number; tokensOut: number }
    >();
    for (const event of events) {
      const key = `${event.kind} | ${event.provider ?? '-'} | ${event.keySource ?? '-'}`;
      const current = groups.get(key) ?? {
        events: 0,
        tokensIn: 0,
        tokensOut: 0,
      };
      current.events += 1;
      current.tokensIn += event.tokensIn ?? 0;
      current.tokensOut += event.tokensOut ?? 0;
      groups.set(key, current);
    }

    console.log('\nBreakdown');
    console.log('kind | provider | key source                 events   tokens in   tokens out');
    for (const [key, value] of [...groups.entries()].sort()) {
      console.log(
        `${key.padEnd(42)} ${String(value.events).padStart(6)} ${String(
          value.tokensIn,
        ).padStart(11)} ${String(value.tokensOut).padStart(12)}`,
      );
    }
    if (groups.size === 0) console.log('(no events)');
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(
    'Usage report failed:',
    error instanceof Error ? error.message : 'Unknown error',
  );
  process.exitCode = 1;
});
