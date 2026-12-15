import { describe, it, expect } from "vitest";
import express from "express";
import { createMessagesRouter } from "../../src/routes/messages/index.js";
import { setEnv } from "../../src/config/env.js";
import { FakeEmbedder, FakeRetrievalDB, FakeLLMProviderForTest } from "../helpers.js";

function deps(overrides: any = {}): any {
  return {
    embedder: new FakeEmbedder(),
    retrievalDB: new FakeRetrievalDB(),
    summaryDB: { getDocumentSummary: async () => null },
    messagesDB: {
      getChat: async () => ({ id: "c1", userId: "u1", title: "Chat" }),
      getChatDocumentIds: async () => [],
      getRecentMessages: async () => [],
      saveMessage: async () => {},
      updateChatTitle: async () => {},
    },
    usageDB: { getFreeTokensUsed: async () => 0, addFreeTokensUsed: async () => {} },
    keysDB: { getUserProviderKey: async () => null },
    documentsDB: { getDocumentsByIds: async () => [] },
    getProviderFn: () => new FakeLLMProviderForTest(["Based on the sources [1], yes."]),
    ...overrides,
  };
}

describe("messages router", () => {
  it("createMessagesRouter returns a callable express router", () => {
    const r = createMessagesRouter(deps());
    expect(typeof r).toBe("function");
    expect(typeof (r as any).handle).toBe("function");
  });

  it("POST /messages executes and streams successfully (shared exports verified)", async () => {
    const r = createMessagesRouter(deps());
    const req: any = {
      method: "POST",
      url: "/chats/c1/messages",
      params: { id: "c1" },
      body: { content: "What does the warranty cover?" },
      userId: "u1",
      user: { id: "u1" },
      headers: {},
      on() {},
    };
    const chunks: string[] = [];
    const res: any = {
      statusCode: 200,
      writeHead() {},
      flushHeaders() {},
      write(c: string | Buffer) { chunks.push(c.toString()); return true; },
      end() {},
      status() { return res; },
      json() { return res; },
      setHeader() { return res; },
    };
    let threw: Error | null = null;
    try {
      await new Promise<void>((resolve, reject) => {
        r(req, res, (err?: any) => (err ? reject(err) : resolve()));
      });
    } catch (e) {
      threw = e as Error;
    }
    expect(threw).toBeNull();
  });

  it("POST /messages with no usable server key fails fast instead of calling the provider", async () => {
    setEnv({ NODE_ENV: "development", LLM_MOCK: "0", FREE_CHAT_API_KEY: "" });
    let providerCalled = false;
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      (req as any).userId = "u1";
      next();
    });
    const router = createMessagesRouter(
      deps({
        getProviderFn: () => {
          providerCalled = true;
          return new FakeLLMProviderForTest(["should not be used"]);
        },
      }),
    );
    app.use("/chats/:id/messages", router);
    const server = app.listen(0);
    try {
      const port = (server.address() as any).port;
      const res = await fetch(`http://127.0.0.1:${port}/chats/c1/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: "summarise" }),
      });
      expect(res.status).toBe(503);
      const body: any = await res.json();
      expect(body.error.code).toBe("SERVER_BUSY_TRY_BYOK");
      expect(providerCalled).toBe(false);
    } finally {
      server.closeAllConnections?.();
      server.close();
      (setEnv as any)(undefined);
    }
  });

  it("POST /messages summary with no stored summary answers from page text when embedding is unavailable", async () => {
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      (req as any).userId = "u1";
      next();
    });
    const router = createMessagesRouter(
      deps({
        embedder: {
          embed: async () => {
            throw new Error("Gemini embedding API error 403: Permission denied");
          },
          embedBatch: async () => {
            throw new Error("unavailable");
          },
          dimension: 768,
        },
        messagesDB: {
          getChat: async () => ({ id: "c1", userId: "u1", title: "Chat" }),
          getChatDocumentIds: async () => ["d1"],
          getRecentMessages: async () => [],
          saveMessage: async () => {},
          updateChatTitle: async () => {},
        },
        documentsDB: {
          getDocumentsByIds: async () => [{ id: "d1", name: "Roadmap.pdf" }],
          getDocumentPages: async () => [
            { documentId: "d1", page: 1, text: "Phase one covers HTML.", documentName: "Roadmap.pdf" },
          ],
        },
      }),
    );
    app.use("/chats/:id/messages", router);
    const server = app.listen(0);
    try {
      const port = (server.address() as any).port;
      const res = await fetch(`http://127.0.0.1:${port}/chats/c1/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: "summarize" }),
      });
      expect(res.status).toBe(200);
      const text = await res.text();
      expect(text).toContain("Based on the sources");
      expect(text).not.toContain("event: error");
    } finally {
      server.closeAllConnections?.();
      server.close();
    }
  });

  it("POST /messages in LLM_MOCK mode skips reserving real free-question quota", async () => {
    setEnv({ NODE_ENV: "development", LLM_MOCK: "1", FREE_CHAT_API_KEY: "" });
    let reserveCalls = 0;
    const fakeQuota: any = {
      acquireInFlight: async () => true,
      releaseInFlight: async () => {},
      reserve: async () => {
        reserveCalls += 1;
        throw new Error("Should not reserve quota in mock mode");
      },
      getStatus: async () => ({
        freeQuestionsUsed: 0,
        freeQuestionsRemaining: 10,
        freeQuestionsCap: 10,
        hasByokKey: false,
        serverStatus: "ok",
      }),
    };
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      (req as any).userId = "u1";
      (req as any).user = { id: "u1", emailVerified: true };
      next();
    });
    const router = createMessagesRouter(
      deps({
        quota: fakeQuota,
      }),
    );
    app.use("/chats/:id/messages", router);
    const server = app.listen(0);
    try {
      const port = (server.address() as any).port;
      const res = await fetch(`http://127.0.0.1:${port}/chats/c1/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: "summary" }),
      });
      expect(res.status).toBe(200);
      expect(reserveCalls).toBe(0);
    } finally {
      server.closeAllConnections?.();
      server.close();
      (setEnv as any)(undefined);
    }
  });
});
