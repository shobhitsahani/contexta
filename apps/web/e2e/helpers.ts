import { expect, type Page } from "@playwright/test";

/**
 * Navigate and wait for React to hydrate.
 *
 * Next.js server-renders the forms, so inputs are visible before their React
 * handlers exist. Typing too early leaves the controlled state empty and the
 * submit button disabled. The ThemeProvider sets `data-hydrated` on <html>
 * after mount, which is the signal every spec waits on.
 */
export async function gotoHydrated(page: Page, path: string) {
  await page.goto(path);
  await waitForHydration(page);
}

export async function waitForHydration(page: Page) {
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true", {
    timeout: 30_000,
  });
}
