import { describe, expect, it, vi } from "vitest";
import {
  FIXED_EMBEDDING_DIMENSION,
  GeminiEmbedder,
} from "../../src/services/ingestion/embed.js";

describe("Gemini Embedder", () => {
  it("defaults to 768 fixed dimensions", () => {
    const embedder = new GeminiEmbedder({ apiKey: "test-api-key" });
    expect(embedder.dimension).toBe(FIXED_EMBEDDING_DIMENSION);
    expect(embedder.model).toBe("gemini-embedding-2");
  });

  it("embeds a single text and returns a 768-dim vector", async () => {
    const mockVector = new Array(768).fill(0.123);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        embedding: { values: mockVector },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const embedder = new GeminiEmbedder({ apiKey: "test-api-key" });
    const vec = await embedder.embed("Hello Contexta Embedding");

    expect(vec).toHaveLength(768);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain("models/gemini-embedding-2:embedContent");
    vi.unstubAllGlobals();
  });

  it("embeds multiple texts in per-chunk v2 requests with title prefix", async () => {
    const fetchMock = vi.fn().mockImplementation(async (_url, init) => {
      const body = JSON.parse(init.body);
      const text: string = body.content.parts[0].text;
      return {
        ok: true,
        json: async () => ({
          embedding: { values: new Array(768).fill(text.includes("Text 1") ? 0.1 : 0.2) },
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const embedder = new GeminiEmbedder({ apiKey: "test-api-key" });
    const vecs = await embedder.embedBatch(["Text 1", "Text 2"]);

    expect(vecs).toHaveLength(2);
    expect(vecs[0]).toHaveLength(768);
    expect(vecs[1]).toHaveLength(768);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const calledBody = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(calledBody.content.parts[0].text).toBe("title: document | text: Text 1");
    expect(calledBody.taskType).toBeUndefined();
    expect(calledBody.embedContentConfig.outputDimensionality).toBe(768);
    vi.unstubAllGlobals();
  });

  it("retries on rate limit (429) with exponential backoff", async () => {
    let callCount = 0;
    const mockVector = new Array(768).fill(0.5);

    const fetchMock = vi.fn().mockImplementation(async () => {
      callCount++;
      if (callCount === 1) {
        return {
          ok: false,
          status: 429,
          text: async () => "Rate limit exceeded: 429 RESOURCE_EXHAUSTED",
        };
      }
      return {
        ok: true,
        json: async () => ({
          embedding: { values: mockVector },
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const embedder = new GeminiEmbedder({
      apiKey: "test-api-key",
      maxRetries: 2,
    });
    const vec = await embedder.embed("Retry test query");

    expect(callCount).toBe(2);
    expect(vec).toHaveLength(768);
    vi.unstubAllGlobals();
  });
});
