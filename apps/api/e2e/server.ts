/**
 * Playwright API server.
 *
 * Boots the real Express app against the docker-compose Postgres with
 * deterministic LLM output. `NODE_ENV=test` enables the test-only mailbox
 * that the browser specs use to read verification links.
 */
import 'dotenv/config';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';

process.env.NODE_ENV = 'test';
process.env.LLM_MOCK = '1';
process.env.DEMO_SEED_ENABLED = 'true';
process.env.WEB_SEARCH_ENABLED = 'true';

const { createDatabase } = await import('../src/db/client.js');
const { getEnv } = await import('../src/config/env.js');

const env = getEnv();
const { db, pool } = createDatabase(env.DATABASE_URL);

await migrate(db, {
  migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)),
});
await pool.end();

await import('../src/index.js');
