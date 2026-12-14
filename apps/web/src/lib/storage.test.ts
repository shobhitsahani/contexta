import { describe, expect, it } from "vitest";
import { clearContextaStorage } from "./storage";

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
