import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { AppError } from "./types";
import { isWaking, markWaking, resolveUrl } from "./api/client";

describe("API Client & Error State", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("creates AppError with status and code", () => {
    const error = new AppError({
      code: "KEY_REQUIRED",
      message: "API key is required",
      status: 402,
    });

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("AppError");
    expect(error.code).toBe("KEY_REQUIRED");
    expect(error.message).toBe("API key is required");
    expect(error.status).toBe(402);
  });

  it("handles markWaking and isWaking window correctly", () => {
    markWaking();
    expect(isWaking()).toBe(true);
  });

  it("resolves relative API routes same-origin under /api", () => {
    expect(resolveUrl("/me")).toBe("/api/me");
    expect(resolveUrl("me")).toBe("/api/me");
    expect(resolveUrl("/chats")).toBe("/api/chats");
    expect(resolveUrl("/api/auth/sign-in/social")).toBe(
      "/api/auth/sign-in/social",
    );
    expect(resolveUrl("/api")).toBe("/api");
    expect(resolveUrl("https://example.com/health")).toBe(
      "https://example.com/health",
    );
    expect(resolveUrl("http://localhost:3001/health")).toBe(
      "http://localhost:3001/health",
    );
  });

  it("keeps /me same-origin as /api/me even when NEXT_PUBLIC_API_URL is set", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://contexta-api-k1hl.onrender.com");
    vi.resetModules();
    const freshClient = await import("./api/client");

    expect(freshClient.resolveUrl("/me")).toBe("/api/me");
    expect(freshClient.resolveUrl("/chats")).toBe("/api/chats");
    expect(freshClient.resolveUrl("/api/auth/callback/google")).toBe(
      "/api/auth/callback/google",
    );
  });
});
