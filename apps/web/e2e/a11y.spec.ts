import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const PAGES = ["/", "/login", "/signup", "/privacy", "/terms", "/demo"];

for (const path of PAGES) {
  test(`no WCAG A/AA violations on ${path}`, async ({ page }) => {
    await page.goto(path);
    // Let fonts, theme tokens, and client components settle.
    await page.waitForTimeout(500);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    const summary = results.violations
      .map((violation) => `${violation.id}: ${violation.help}`)
      .join("\n");
    expect(results.violations, summary).toEqual([]);
  });
}
