import { defineConfig, devices } from "@playwright/test";

const WEB_URL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";
const API_URL = process.env.PLAYWRIGHT_API_URL ?? "http://localhost:3001";

/**
 * Phase 10 end-to-end suite.
 *
 * Requires Docker (Postgres with pgvector + Redis). The API runs with
 * LLM_MOCK=1 and NODE_ENV=test so no provider key or network is needed.
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL: WEB_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "docker compose -f ../../docker-compose.yml up -d postgres redis",
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command: "pnpm --filter @contexta/api exec tsx e2e/server.ts",
      url: `${API_URL}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: {
        NODE_ENV: "test",
        LLM_MOCK: "1",
        DEMO_SEED_ENABLED: "true",
        PORT: "3001",
        BETTER_AUTH_URL: API_URL,
        WEB_ORIGIN: WEB_URL,
        DATABASE_URL:
          process.env.DATABASE_URL ?? "postgresql://contexta:contexta@localhost:5432/contexta",
        BETTER_AUTH_SECRET: "e2e-better-auth-secret-that-is-long-enough",
        KEY_ENCRYPTION_SECRET:
          "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
        FREE_CHAT_API_KEY: "test-key",
        EMBEDDING_API_KEY: "test-key",
      },
    },
    {
      command: "pnpm --filter @contexta/web dev",
      url: WEB_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: {
        NEXT_PUBLIC_API_URL: API_URL,
      },
    },
  ],
});
