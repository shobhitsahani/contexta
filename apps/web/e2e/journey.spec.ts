import { test, expect, type APIRequestContext } from "@playwright/test";
import { gotoHydrated, waitForHydration } from "./helpers";

const API_URL = process.env.PLAYWRIGHT_API_URL ?? "http://localhost:3001";

async function signupAndVerify(page: import("@playwright/test").Page, request: APIRequestContext) {
  const email = `journey-${Date.now()}@example.com`;
  const password = "correct-horse-battery";

  await gotoHydrated(page, "/signup");
  await page.getByLabel(/^Name/i).fill("Journey User");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page.getByText("Check your email")).toBeVisible();

  const mailbox = await request.get(
    `${API_URL}/api/test/last-email?email=${encodeURIComponent(email)}`,
  );
  expect(mailbox.ok(), "test mailbox must be available when NODE_ENV=test").toBeTruthy();
  const message = (await mailbox.json()) as { text: string };
  const link = message.text.match(/https?:\/\/[^\s]+/)?.[0];
  expect(link, "verification email should contain a link").toBeTruthy();
  await page.goto(link!);

  await gotoHydrated(page, "/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await waitForHydration(page);
}

test("upload, ask, and search the web from the workspace", async ({ page, request }) => {
  await signupAndVerify(page, request);

  await page
    .getByLabel("Add documents to this chat")
    .setInputFiles({
      name: "handbook.txt",
      mimeType: "text/plain",
      buffer: Buffer.from(
        "Section 3.2: Employees may carry over up to five unused vacation days into the next calendar year.",
      ),
    });

  await expect(page.getByText("Before your first upload")).toBeVisible();
  await page.getByLabel(/I understand and agree to this processing/i).check();
  await page.getByRole("button", { name: "I understand" }).click();
  await expect(page.getByText("Before your first upload")).toBeHidden();

  // The documents panel lists the upload and its ingestion status.
  await page.getByRole("button", { name: /^documents/i }).click();
  const panel = page.getByRole("complementary", { name: "Documents" });
  await expect(panel).toBeVisible();
  await expect(panel.getByText("handbook.txt")).toBeVisible();
  await expect(panel.getByText("Ready")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Close documents panel" }).click();
  await expect(panel).toBeHidden();

  const composer = page.getByRole("textbox", { name: "Ask about your documents" });

  // A question the mock model answers from the document.
  await composer.fill("What does the handbook say about vacation?");
  await composer.press("Enter");
  await expect(
    page.getByText(/the uploaded document covers this topic/i).first(),
  ).toBeVisible({ timeout: 30_000 });

  // A question the mock model reports as missing, which reveals the web button.
  await composer.fill("What about something not in the document?");
  await composer.press("Enter");
  await expect(page.getByText("This isn’t in your document.").first()).toBeVisible({
    timeout: 30_000,
  });

  const searchButton = page.getByRole("button", { name: /search the web/i }).first();
  await expect(searchButton).toBeVisible();
  await searchButton.click();

  await expect(page.getByText("From the web, not your document").first()).toBeVisible({
    timeout: 30_000,
  });
  // Expand the collapsed "2 sources" tray to verify the cited web links.
  await page.getByRole("button", { name: /2 sources/i }).first().click();
  await expect(page.getByRole("link", { name: /example\.com/i }).first()).toBeVisible();
});
