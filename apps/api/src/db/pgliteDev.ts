import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import type { Db } from './client.js';
import * as schema from './schema.js';

/**
 * Persistent local Postgres fallback (PGlite) for development when no external
 * PostgreSQL instance is running on DATABASE_URL.
 */
export async function createDevPgliteDatabase(): Promise<{
  db: Db;
  close: () => Promise<void>;
}> {
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');

  const dataDir = path.resolve(process.cwd(), '.pglite-data');
  const client = new PGlite(dataDir);
  const db = drizzle(client, { schema });

  await client.exec(`
    CREATE TABLE IF NOT EXISTS "_pglite_migrations" (
      "filename" text PRIMARY KEY,
      "applied_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  const appliedRows = await client.query<{ filename: string }>(
    'SELECT "filename" FROM "_pglite_migrations"',
  );
  const applied = new Set(appliedRows.rows.map((r) => r.filename));

  const migrationsDir = path.resolve(process.cwd(), 'drizzle');
  const files = readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = readFileSync(path.join(migrationsDir, file), 'utf8');
    const statements = sql.split('--> statement-breakpoint');
    for (const statement of statements) {
      const trimmed = statement.trim();
      if (!trimmed) continue;
      if (/create\s+extension/i.test(trimmed)) continue;
      if (/"chunks"/i.test(trimmed)) continue;
      await client.exec(trimmed);
    }
    await client.query(
      'INSERT INTO "_pglite_migrations" ("filename") VALUES ($1) ON CONFLICT DO NOTHING',
      [file],
    );
  }

  return {
    db: db as unknown as Db,
    close: () => client.close(),
  };
}
