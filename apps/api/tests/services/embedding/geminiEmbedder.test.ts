import { afterEach, describe, expect, it, vi } from "vitest";
import {
  formatEmbedding2Text,
  GeminiEmbedder,
  isGeminiEmbedding2Model,
} from "../../../src/services/ingestion/embed.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("isGeminiEmbedding2Model", () => {
  it("matches gemini-embedding-2 with or without models/ prefix or version suffix", () => {
    expect(isGeminiEmbedding2Model("gemini-embedding-2")).toBe(true);
    expect(isGeminiEmbedding2Model("models/gemini-embedding-2")).toBe(true);
    expect(isGeminiEmbedding2Model("gemini-embedding-2-preview")).toBe(true);
    expect(isGeminiEmbedding2Model("gemini-embedding-001")).toBe(false);
    expect(isGeminiEmbedding2Model("models/gemini-embedding-001")).toBe(false);
  });
});

describe("formatEmbedding2Text", () => {
  it("formats query text with inline task prefix", () => {
    expect(
      formatEmbedding2Text("How long is the warranty?", "RETRIEVAL_QUERY"),
    ).toBe("task: question answering | query: How long is the warranty?");
  });

  it("formats document text with title prefix and fallback title", () => {
    expect(
      formatEmbedding2Text("24 months warranty", "RETRIEVAL_DOCUMENT", "policy.pdf"),
    ).toBe("title: policy.pdf | text: 24 months warranty");
    expect(
      formatEmbedding2Text("24 months warranty", "RETRIEVAL_DOCUMENT"),
    ).toBe("title: document | text: 24 months warranty");
  });
});

describe("GeminiEmbedder dual-mode", () => {
  it("keeps legacy :batchEmbedContents and taskType for gemini-embedding-001", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        embeddings: [
          { values: new Array(768).fill(0.1) },
          { values: new Array(768).fill(0.2) },
        ],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const embedder = new GeminiEmbedder({
      apiKey: "test-api-key",
      model: "gemini-embedding-001",
      taskType: "RETRIEVAL_QUERY",
    });
    const vecs = await embedder.embedBatch(["q1", "q2"]);

    expect(vecs).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("models/gemini-embedding-001:batchEmbedContents");
    const body = JSON.parse(init.body);
    expect(body.requests).toHaveLength(2);
    expect(body.requests[0].taskType).toBe("RETRIEVAL_QUERY");
  });

  it("sends one :embedContent call per chunk for gemini-embedding-2 and preserves order", async () => {
    const fetchMock = vi.fn().mockImplementation(async (_url, init) => {
      const parsed = JSON.parse(init.body);
      const text: string = parsed.content.parts[0].text;
      // Delay first item slightly more to prove order preservation under concurrency
      if (text.includes("chunk-0")) {
        await new Promise((r) => setTimeout(r, 15));
      }
      const marker = text.includes("chunk-0") ? 0 : text.includes("chunk-1") ? 1 : 2;
      return {
        ok: true,
        json: async () => ({
          embedding: { values: new Array(768).fill(marker) },
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const embedder = new GeminiEmbedder({
      apiKey: "test-api-key",
      model: "gemini-embedding-2",
      dimension: 768,
      concurrency: 2,
    });
    const vecs = await embedder.embedBatch(
      ["chunk-0", "chunk-1", "chunk-2"],
      ["doc-a.pdf", "doc-b.pdf", "doc-c.pdf"],
    );

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(vecs.map((v) => v[0])).toEqual([0, 1, 2]);

    for (let i = 0; i < 3; i++) {
      const [url, init] = fetchMock.mock.calls[i];
      expect(url).toContain("models/gemini-embedding-2:embedContent");
      const body = JSON.parse(init.body);
      expect(body.taskType).toBeUndefined();
      expect(body.embedContentConfig).toEqual({ outputDimensionality: 768 });
    }
    const firstBody = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(firstBody.content.parts[0].text).toBe(
      "title: doc-a.pdf | text: chunk-0",
    );
  });

  it("formats query requests with task prefix and omits taskType on gemini-embedding-2", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        embedding: { values: new Array(768).fill(0.42) },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const embedder = new GeminiEmbedder({
      apiKey: "test-api-key",
      model: "gemini-embedding-2",
      taskType: "RETRIEVAL_QUERY",
    });
    const vec = await embedder.embed("What is the SLA?");

    expect(vec).toHaveLength(768);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.content.parts[0].text).toBe(
      "task: question answering | query: What is the SLA?",
    );
    expect(body.taskType).toBeUndefined();
    expect(body.embedContentConfig).toEqual({ outputDimensionality: 768 });
  });

  it("retries transient 503 errors on gemini-embedding-2", async () => {
    let calls = 0;
    const fetchMock = vi.fn().mockImplementation(async () => {
      calls += 1;
      if (calls === 1) {
        return {
          ok: false,
          status: 503,
          text: async () => "Service unavailable",
        };
      }
      return {
        ok: true,
        json: async () => ({
          embedding: { values: new Array(768).fill(0.9) },
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const embedder = new GeminiEmbedder({
      apiKey: "test-api-key",
      model: "gemini-embedding-2",
      baseDelayMs: 5,
      maxRetries: 2,
    });
    const vec = await embedder.embed("retry me");

    expect(calls).toBe(2);
    expect(vec[0]).toBe(0.9);
  });

  it("redacts key query params in thrown errors", async () => {
    const fetchMock = vi.fn().mockRejectedValue(
      new Error("fetch failed for https://example.com?key=SECRET_KEY_12345"),
    );
    vi.stubGlobal("fetch", fetchMock);

    const embedder = new GeminiEmbedder({
      apiKey: "SECRET_KEY_12345",
      model: "gemini-embedding-2",
      maxRetries: 0,
    });

    await expect(embedder.embed("boom")).rejects.toThrow("key=[REDACTED]");
    await expect(embedder.embed("boom")).rejects.not.toThrow("SECRET_KEY_12345");
  });

  it("returns empty array without network calls for empty embedBatch", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const embedder = new GeminiEmbedder({
      apiKey: "test-api-key",
      model: "gemini-embedding-2",
    });
    expect(await embedder.embedBatch([])).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("throws when gemini-embedding-2 returns missing embedding values", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ embedding: {} }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const embedder = new GeminiEmbedder({
      apiKey: "test-api-key",
      model: "gemini-embedding-2",
      maxRetries: 0,
    });

    await expect(embedder.embed("bad")).rejects.toThrow("no vector values");
  });

  it("falls back safely when model is whitespace or concurrency is non-finite", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        embedding: { values: new Array(768).fill(0.33) },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const embedder = new GeminiEmbedder({
      apiKey: "test-api-key",
      model: "   ",
      concurrency: Number.NaN,
    });
    expect(embedder.model).toBe("gemini-embedding-2");
    const vecs = await embedder.embedBatch(["a", "b"]);
    expect(vecs).toHaveLength(2);
    expect(vecs[0]?.[0]).toBe(0.33);
    expect(vecs[1]?.[0]).toBe(0.33);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
