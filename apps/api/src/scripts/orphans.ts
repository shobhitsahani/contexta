import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { getEnv } from '../config/env.js';
import { createDatabase } from '../db/client.js';
import { documents } from '../db/schema.js';
import { getStorageService } from '../services/storage.js';

/**
 * Finds document rows whose file is missing from storage.
 *
 * Dry run by default. Pass --delete to remove the rows (chunks, jobs,
 * summaries and chat links cascade with them).
 *
 * Note: the StorageProvider interface has no list operation, so orphaned
 * *files* with no row cannot be found here. Add list() before relying on that
 * half of the check.
 */
async function main(): Promise<void> {
  const shouldDelete = process.argv.includes('--delete');
  const env = getEnv();
  const { db, pool } = createDatabase(env.DATABASE_URL);
  const storage = getStorageService();

  try {
    const rows = await db
      .select({
        id: documents.id,
        name: documents.name,
        storageKey: documents.storageKey,
      })
      .from(documents);

    const missing: typeof rows = [];
    for (const row of rows) {
      if (!(await storage.exists(row.storageKey))) {
        missing.push(row);
      }
    }

    console.log(
      `Scanned ${rows.length} document(s); ${missing.length} have no file in storage.`,
    );
    for (const row of missing) {
      console.log(`  ${row.id}  ${row.name}  ${row.storageKey}`);
    }

    if (missing.length === 0) {
      return;
    }

    if (!shouldDelete) {
      console.log('Dry run. Re-run with --delete to remove these rows.');
      return;
    }

    for (const row of missing) {
      await db.delete(documents).where(eq(documents.id, row.id));
    }
    console.log(`Deleted ${missing.length} document row(s).`);
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(
    'Orphan check failed:',
    error instanceof Error ? error.message : 'Unknown error',
  );
  process.exitCode = 1;
});
