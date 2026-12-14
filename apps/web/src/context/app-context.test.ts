import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearContextaStorage } from "@/lib/storage";
import { AppProvider } from "./app-context";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const { chatsListMock, docsListMock, bookmarksListMock } = vi.hoisted(() => ({
  chatsListMock: vi.fn(),
  docsListMock: vi.fn(),
  bookmarksListMock: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  chatsApi: { list: chatsListMock },
  documentsApi: { list: docsListMock },
  bookmarksApi: { list: bookmarksListMock },
}));

describe("AppProvider sign-out race guard", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    chatsListMock.mockReset();
    docsListMock.mockReset();
    bookmarksListMock.mockReset();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    localStorage.clear();
  });

  it("does not write chats or documents to localStorage if in-flight fetches resolve after clearContextaStorage", async () => {
    const chatsDef = deferred<Array<{ id: string; title: string; pinned: boolean; userId: string; createdAt: string; updatedAt: string }>>();
    const docsDef = deferred<Array<{ id: string; name: string }>>();
    const bookmarksDef = deferred<Array<unknown>>();

    let capturedChatSignal: AbortSignal | undefined;
    let capturedDocSignal: AbortSignal | undefined;
    chatsListMock.mockImplementation((opts?: { signal?: AbortSignal }) => {
      capturedChatSignal = opts?.signal;
      return chatsDef.promise;
    });
    docsListMock.mockImplementation((opts?: { signal?: AbortSignal }) => {
      capturedDocSignal = opts?.signal;
      return docsDef.promise;
    });
    bookmarksListMock.mockImplementation(() => bookmarksDef.promise);

    await act(async () => {
      root.render(React.createElement(AppProvider, null, React.createElement("div", null, "ok")));
    });

    await act(async () => {
      clearContextaStorage();
    });

    expect(capturedChatSignal?.aborted).toBe(true);
    expect(capturedDocSignal?.aborted).toBe(true);

    expect(localStorage.getItem("contexta_chats")).toBeNull();
    expect(localStorage.getItem("contexta_documents")).toBeNull();

    await act(async () => {
      chatsDef.resolve([
        {
          id: "00000000-0000-4000-8000-000000000001",
          title: "Leaked Chat",
          pinned: false,
          userId: "u1",
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
        },
      ]);
      docsDef.resolve([
        { id: "00000000-0000-4000-8000-000000000002", name: "Leaked.pdf" },
      ]);
      bookmarksDef.resolve([]);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(localStorage.getItem("contexta_chats")).toBeNull();
    expect(localStorage.getItem("contexta_documents")).toBeNull();
  });
});
