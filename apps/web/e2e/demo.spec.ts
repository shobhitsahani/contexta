import { test, expect } from "@playwright/test";

test("the demo streams a grounded answer with the mock model", async ({ page }) => {
  await page.goto("/demo");

  const composer = page.locator("textarea").first();
  await expect(composer).toBeVisible({ timeout: 30_000 });

  await composer.fill("What are the vacation rules?");
  await composer.press("Enter");

  await expect(page.getByText(/deterministic mock answer/i).first()).toBeVisible({
    timeout: 30_000,
  });
});

test("the demo limit is visible and the signup call to action exists", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.getByText(/Sign up to chat with your own files/i).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /sign up/i }).first()).toBeVisible();
});
