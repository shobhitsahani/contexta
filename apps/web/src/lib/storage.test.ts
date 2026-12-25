import { describe, expect, it } from "vitest";
import {
  ACTIVE_USER_STORAGE_KEY,
  clearContextaStorage,
  syncActiveUserStorage,
} from "./storage";

function createMemoryStorage(initial: Record<string, string>): Storage {
  const store = new Map(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe("clearContextaStorage", () => {
  it("clears all contexta_* keys while preserving non-user-data keys", () => {
    const storage = createMemoryStorage({
      contexta_chats: "[]",
      contexta_documents: "[]",
      contexta_messages_store: "{}",
      contexta_saved_prompts: "[]",
      contexta_saved_skills: "[]",
      contexta_pending_prompt: "hello",
      contexta_key_expirations: "{}",
      contexta_pinned_models: "[]",
      contexta_doc_chunks_123: "[]",
      "contexta-preferences": JSON.stringify({
        memories: [{ id: "m1", content: "private memory", createdAt: "2026-01-01" }],
        projects: [{ id: "p1", name: "Secret project" }],
      }),
      "contexta-theme": "dark",
      unrelated_key: "keep",
    });

    clearContextaStorage(storage);

    expect(storage.getItem("contexta_chats")).toBeNull();
    expect(storage.getItem("contexta_documents")).toBeNull();
    expect(storage.getItem("contexta_messages_store")).toBeNull();
    expect(storage.getItem("contexta_saved_prompts")).toBeNull();
    expect(storage.getItem("contexta_saved_skills")).toBeNull();
    expect(storage.getItem("contexta_pending_prompt")).toBeNull();
    expect(storage.getItem("contexta_key_expirations")).toBeNull();
    expect(storage.getItem("contexta_pinned_models")).toBeNull();
    expect(storage.getItem("contexta_doc_chunks_123")).toBeNull();
    expect(storage.getItem("contexta-preferences")).toBeNull();
    expect(storage.getItem("contexta-theme")).toBe("dark");
    expect(storage.getItem("unrelated_key")).toBe("keep");
  });
});

describe("syncActiveUserStorage", () => {
  it("clears cached user storage and updates active user id when user changes", () => {
    const storage = createMemoryStorage({
      [ACTIVE_USER_STORAGE_KEY]: "user-a",
      contexta_chats: '[{"id":"chat-a"}]',
      contexta_documents: "[]",
      "contexta-preferences": '{"memories":[]}',
      "contexta-theme": "dark",
      unrelated_key: "keep",
    });

    const cleared = syncActiveUserStorage("user-b", storage);

    expect(cleared).toBe(true);
    expect(storage.getItem(ACTIVE_USER_STORAGE_KEY)).toBe("user-b");
    expect(storage.getItem("contexta_chats")).toBeNull();
    expect(storage.getItem("contexta_documents")).toBeNull();
    expect(storage.getItem("contexta-preferences")).toBeNull();
    expect(storage.getItem("contexta-theme")).toBe("dark");
    expect(storage.getItem("unrelated_key")).toBe("keep");
  });

  it("clears legacy cached storage when active user id is missing", () => {
    const storage = createMemoryStorage({
      contexta_chats: '[{"id":"chat-legacy"}]',
      "contexta-preferences": '{"memories":[]}',
      "contexta-theme": "light",
    });

    const cleared = syncActiveUserStorage("user-b", storage);

    expect(cleared).toBe(true);
    expect(storage.getItem(ACTIVE_USER_STORAGE_KEY)).toBe("user-b");
    expect(storage.getItem("contexta_chats")).toBeNull();
    expect(storage.getItem("contexta-preferences")).toBeNull();
    expect(storage.getItem("contexta-theme")).toBe("light");
  });

  it("keeps cached user storage when active user id matches", () => {
    const storage = createMemoryStorage({
      [ACTIVE_USER_STORAGE_KEY]: "user-a",
      contexta_chats: '[{"id":"chat-a"}]',
      "contexta-preferences": '{"memories":[]}',
    });

    const cleared = syncActiveUserStorage("user-a", storage);

    expect(cleared).toBe(false);
    expect(storage.getItem(ACTIVE_USER_STORAGE_KEY)).toBe("user-a");
    expect(storage.getItem("contexta_chats")).toBe('[{"id":"chat-a"}]');
    expect(storage.getItem("contexta-preferences")).toBe('{"memories":[]}');
  });

  it("ignores empty or whitespace user ids without clearing storage", () => {
    const storage = createMemoryStorage({
      [ACTIVE_USER_STORAGE_KEY]: "user-a",
      contexta_chats: '[{"id":"chat-a"}]',
    });

    expect(syncActiveUserStorage("", storage)).toBe(false);
    expect(syncActiveUserStorage("   ", storage)).toBe(false);
    expect(storage.getItem(ACTIVE_USER_STORAGE_KEY)).toBe("user-a");
    expect(storage.getItem("contexta_chats")).toBe('[{"id":"chat-a"}]');
  });

  it("handles throwing storage implementations safely", () => {
    const throwingGet: Storage = {
      ...createMemoryStorage({}),
      getItem() {
        throw new Error("denied");
      },
    };
    const throwingSet: Storage = {
      ...createMemoryStorage({ [ACTIVE_USER_STORAGE_KEY]: "user-a", contexta_chats: "[]" }),
      setItem() {
        throw new Error("quota");
      },
    };

    expect(syncActiveUserStorage("user-b", throwingGet)).toBe(false);
    expect(syncActiveUserStorage("user-b", throwingSet)).toBe(true);
    expect(throwingSet.getItem("contexta_chats")).toBeNull();
  });

  it("handles a throwing window.localStorage getter without crashing", () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(
      window,
      "localStorage",
    );
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new Error("SecurityError");
      },
    });
    try {
      const custom = createMemoryStorage({
        [ACTIVE_USER_STORAGE_KEY]: "user-a",
        contexta_chats: "[]",
      });
      expect(() => clearContextaStorage()).not.toThrow();
      expect(syncActiveUserStorage("user-b")).toBe(false);
      expect(syncActiveUserStorage("user-b", custom)).toBe(true);
      expect(custom.getItem("contexta_chats")).toBeNull();
      expect(custom.getItem(ACTIVE_USER_STORAGE_KEY)).toBe("user-b");
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(window, "localStorage", originalDescriptor);
      }
    }
  });
});
