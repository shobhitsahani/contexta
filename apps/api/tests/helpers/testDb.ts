import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import type { Db } from '../../src/db/client.js';
import * as schema from '../../src/db/schema.js';

export interface TestDatabase {
  client: PGlite;
  db: Db;
  close(): Promise<void>;
}

let migrationStatements: string[] | null = null;

function loadMigrationStatements(): string[] {
  if (migrationStatements) return migrationStatements;

  const migrationsDir = path.resolve(process.cwd(), 'drizzle');
  const files = readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  const statements: string[] = [];
  for (const file of files) {
    const sql = readFileSync(path.join(migrationsDir, file), 'utf8');
    for (const statement of sql.split('--> statement-breakpoint')) {
      const trimmed = statement.trim();
      if (!trimmed) continue;
      if (/create\s+extension/i.test(trimmed)) continue;
      if (/"chunks"/i.test(trimmed)) continue;
      statements.push(trimmed);
    }
  }

  migrationStatements = statements;
  return statements;
}

/**
 * One migrated PGlite per test process, reset between tests by truncation.
 *
 * Booting PGlite costs ~2s of WASM startup, so creating a fresh database in
 * every beforeEach made the full suite flaky under parallel workers (hook
 * timeouts). Vitest runs one file per fork process and tests within a file
 * sequentially, so a process-wide client with a truncate reset preserves
 * per-test isolation without the boot cost.
 */
let sharedClient: Promise<PGlite> | null = null;

function getSharedClient(): Promise<PGlite> {
  if (!sharedClient) {
    sharedClient = (async () => {
      const client = new PGlite();
      await client.exec('select 1');
      for (const statement of loadMigrationStatements()) {
        await client.exec(statement);
      }
      return client;
    })();
  }
  return sharedClient;
}

async function truncateAllTables(client: PGlite): Promise<void> {
  const result = await client.query<{ tablename: string }>(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public'",
  );
  const tables = result.rows.map((row) => `"${row.tablename.replaceAll('"', '""')}"`);
  if (tables.length === 0) return;
  await client.exec(`TRUNCATE ${tables.join(', ')} RESTART IDENTITY CASCADE`);
}

/**
 * Applies the real Drizzle migration to in-memory Postgres (PGlite).
 *
 * PGlite does not ship pgvector, so statements for the `chunks` table are
 * skipped. Agent 3's tables (auth, chats, settings, usage) are unaffected.
 */
export async function createTestDatabase(): Promise<TestDatabase> {
  const client = await getSharedClient();
  await truncateAllTables(client);
  const db = drizzle(client, { schema });

  return {
    // Tests must not close the process-wide client; delegate everything to
    // the shared instance but turn close() into a reset.
    client: new Proxy(client, {
      get(target, prop) {
        if (prop === 'close') {
          return async () => {
            await truncateAllTables(client);
          };
        }
        const value = Reflect.get(target, prop, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    }) as PGlite,
    db: db as unknown as Db,
    // The client is process-wide; closing is handled by the worker exiting.
    close: async () => {
      await truncateAllTables(client);
    },
  };
}
