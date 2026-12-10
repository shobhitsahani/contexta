import { test, expect } from "@playwright/test";
import { gotoHydrated } from "./helpers";

test("the demo answers from the sample handbook", async ({ page }) => {
  await gotoHydrated(page, "/demo");

  const composer = page.getByRole("textbox", { name: /ask about your documents/i });
  await expect(composer).toBeVisible({ timeout: 30_000 });

  await composer.fill("What are the vacation rules?");
  await composer.press("Enter");

  await expect(page.getByText(/deterministic mock answer/i).first()).toBeVisible({
    timeout: 30_000,
  });
});

test("the demo banner links to signup", async ({ page }) => {
  await gotoHydrated(page, "/demo");
  await expect(page.getByText("You are in the demo.")).toBeVisible();
  await expect(
    page.getByRole("link", { name: /sign up to upload your own documents/i }).first(),
  ).toBeVisible();
});
