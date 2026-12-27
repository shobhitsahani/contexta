import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { getEnv, setEnv, hasUsableFreeChatKey, type Env } from "../../src/config/env.js";

describe("config/env", () => {
  const original = process.env;

  beforeEach(() => {
    process.env = { ...original };
    // Reset cached env so getEnv re-reads
    (setEnv as any)(undefined);
  });

  afterEach(() => {
    process.env = original;
  });

  it("applies defaults when env vars missing", () => {
    delete process.env.NODE_ENV;
    delete process.env.FREE_TOKEN_CAP;
    delete process.env.EMBEDDING_DIMENSIONS;
    const env = getEnv();
    expect(env.NODE_ENV).toBe("development");
    expect(env.FREE_TOKEN_CAP).toBe(50000);
    expect(env.EMBEDDING_DIMENSIONS).toBe(768);
    expect(env.HYBRID_SEARCH_ENABLED).toBe(true);
  });

  it("setEnv overrides for testing and is reflected in getEnv", () => {
    setEnv({ FREE_TOKEN_CAP: 1000, DEFAULT_TOP_K: 5 } as Partial<Env>);
    const env = getEnv();
    expect(env.FREE_TOKEN_CAP).toBe(1000);
    expect(env.DEFAULT_TOP_K).toBe(5);
    expect(env.EMBEDDING_MODEL).toBe("gemini-embedding-2"); // default still present
  });

  it("allows rolling back EMBEDDING_MODEL to gemini-embedding-001 via env", () => {
    process.env.EMBEDDING_MODEL = "gemini-embedding-001";
    const env = getEnv();
    expect(env.EMBEDDING_MODEL).toBe("gemini-embedding-001");
  });

  it("treats empty EMBEDDING_MODEL and EMBEDDING_API_KEY as unset defaults", () => {
    process.env.EMBEDDING_MODEL = "   ";
    process.env.EMBEDDING_API_KEY = "";
    const env = getEnv();
    expect(env.EMBEDDING_MODEL).toBe("gemini-embedding-2");
    expect(env.EMBEDDING_API_KEY).toBe("test-key");
  });

  it("coerces numeric strings", () => {
    process.env.DEFAULT_SCORE_THRESHOLD = "0.7";
    const env = getEnv();
    expect(env.DEFAULT_SCORE_THRESHOLD).toBe(0.7);
  });

  it("treats an empty FREE_CHAT_API_KEY as unset, not a usable key", () => {
    setEnv({ NODE_ENV: "development", LLM_MOCK: "0", FREE_CHAT_API_KEY: "" });
    // Normalized to the placeholder default, and unusable outside tests.
    expect(getEnv().FREE_CHAT_API_KEY).toBe("test-key");
    expect(hasUsableFreeChatKey(getEnv())).toBe(false);

    setEnv({ FREE_CHAT_API_KEY: "real-server-key" });
    expect(hasUsableFreeChatKey(getEnv())).toBe(true);
  });

  it("parses ALLOW_LOCAL_LLM_URLS with default false and strict boolean coercion", () => {
    delete process.env.ALLOW_LOCAL_LLM_URLS;
    expect(getEnv().ALLOW_LOCAL_LLM_URLS).toBe(false);

    (setEnv as any)(undefined);
    process.env.ALLOW_LOCAL_LLM_URLS = "false";
    expect(getEnv().ALLOW_LOCAL_LLM_URLS).toBe(false);

    (setEnv as any)(undefined);
    process.env.ALLOW_LOCAL_LLM_URLS = "true";
    expect(getEnv().ALLOW_LOCAL_LLM_URLS).toBe(true);
  });
});
