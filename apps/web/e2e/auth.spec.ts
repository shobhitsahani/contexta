import { test, expect, type APIRequestContext } from "@playwright/test";

const API_URL = process.env.PLAYWRIGHT_API_URL ?? "http://localhost:3001";

async function lastEmail(request: APIRequestContext, email: string) {
  const response = await request.get(
    `${API_URL}/api/test/last-email?email=${encodeURIComponent(email)}`,
  );
  expect(response.ok(), "test mailbox must be available when NODE_ENV=test").toBeTruthy();
  return (await response.json()) as { subject: string; text: string };
}

test("signup, email verification, login, and the first-upload privacy gate", async ({
  page,
  request,
}) => {
  const email = `e2e-${Date.now()}@example.com`;
  const password = "correct-horse-battery";

  await page.goto("/signup");
  await page.getByLabel("Full name").fill("E2E User");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password (min. 8 characters)").fill(password);
  await page.getByRole("button", { name: /create account|sign up/i }).click();

  await expect(page.getByText("Check your email")).toBeVisible();

  const message = await lastEmail(request, email);
  expect(message.subject).toContain("Verify");
  const link = message.text.match(/https?:\/\/[^\s]+/)?.[0];
  expect(link, "verification email should contain a link").toBeTruthy();

  const verifyResponse = await page.goto(link!);
  expect(verifyResponse?.status()).toBeLessThan(500);

  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /sign in|log in/i }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  // The first upload for a free-tier account must show the privacy notice.
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: "privacy-check.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Contexta e2e privacy acknowledgement document."),
    });

  await expect(page.getByText("Before your first upload")).toBeVisible();
  await page
    .getByLabel(/I understand and agree to this processing/i)
    .check();
  await page.getByRole("button", { name: "Agree and continue" }).click();
  await expect(page.getByText("Before your first upload")).toBeHidden();
});
