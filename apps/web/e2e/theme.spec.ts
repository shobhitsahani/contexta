import { test, expect } from "@playwright/test";

test("the theme toggle changes the theme and persists after reload", async ({ page }) => {
  await page.goto("/");
  const initial = await page.locator("html").getAttribute("data-theme");
  const toggle = page.getByRole("button", { name: /switch to (dark|light) mode/i }).first();
  await toggle.click();

  const next = await page.locator("html").getAttribute("data-theme");
  expect(next).not.toBe(initial);

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", next!);
});
