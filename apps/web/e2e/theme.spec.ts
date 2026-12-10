import { test, expect } from "@playwright/test";
import { gotoHydrated } from "./helpers";

test("the theme toggle changes the theme and persists after reload", async ({ page }) => {
  await gotoHydrated(page, "/");
  const initial = await page.locator("html").getAttribute("data-theme");

  await page.getByRole("button", { name: /switch to (dark|light) mode/i }).first().click();

  await expect
    .poll(() => page.locator("html").getAttribute("data-theme"))
    .not.toBe(initial);
  const next = await page.locator("html").getAttribute("data-theme");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", next!);
});
