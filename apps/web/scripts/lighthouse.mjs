/**
 * Phase 10 Lighthouse gate.
 *
 * Run against a production build:
 *   pnpm --filter @contexta/web build
 *   pnpm --filter @contexta/web start
 *   pnpm --filter @contexta/web test:lighthouse
 *
 * Every page must reach the thresholds below; the exact score is printed so
 * regressions are visible even when the run passes.
 */
import lighthouse from "lighthouse";
import * as chromeLauncher from "chrome-launcher";

const BASE = process.env.LIGHTHOUSE_BASE_URL ?? "http://localhost:3000";
const PAGES = ["/", "/login", "/demo", "/privacy"];
const THRESHOLDS = {
  performance: 0.7,
  accessibility: 0.9,
  "best-practices": 0.9,
  seo: 0.9,
};

const chrome = await chromeLauncher.launch({
  chromeFlags: ["--headless=new", "--no-sandbox", "--disable-gpu"],
});

let failed = false;
try {
  for (const path of PAGES) {
    const result = await lighthouse(`${BASE}${path}`, {
      port: chrome.port,
      output: "json",
      logLevel: "error",
      onlyCategories: Object.keys(THRESHOLDS),
    });
    if (!result) throw new Error(`Lighthouse returned no result for ${path}`);
    const scores = Object.fromEntries(
      Object.entries(result.lhr.categories).map(([key, category]) => [
        key,
        Math.round((category.score ?? 0) * 100),
      ]),
    );
    const line = Object.entries(scores)
      .map(([key, value]) => `${key}=${value}`)
      .join(" ");
    console.log(`${path.padEnd(10)} ${line}`);
    for (const [key, threshold] of Object.entries(THRESHOLDS)) {
      const score = (scores[key] ?? 0) / 100;
      if (score < threshold) {
        failed = true;
        console.error(
          `  ${key} ${(score * 100).toFixed(0)} is below the ${(
            threshold * 100
          ).toFixed(0)} threshold`,
        );
      }
    }
  }
} finally {
  await chrome.kill();
}

if (failed) process.exit(1);
