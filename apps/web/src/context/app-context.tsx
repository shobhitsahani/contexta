"use client";

import {
  createContext,
  useContext,
  useCallback,
  useRef,
  useState,
  useEffect,
  type ReactNode,
} from "react";
import { type Document, type DocumentStatus } from "@contexta/shared";
import { type AppBookmark, type AppChat } from "@/lib/types";
import {
  bookmarksApi,
  chatsApi,
  documentsApi,
  type UpdateBookmarkBody,
} from "@/lib/api";
import { removeLocalDocumentIndex } from "@/lib/local-doc-index";
import { onContextaStorageCleared } from "@/lib/storage";

const LEGACY_MOCK_CHAT_IDS = new Set([
  "chat-summary-roadmap",
  "chat-1",
  "chat-2",
]);
const LEGACY_MOCK_DOC_IDS = new Set([
  "doc-roadmap",
  "doc-1",
  "doc-2",
  "doc-3",
]);

const INITIAL_CHATS: AppChat[] = [];

const INITIAL_DOCUMENTS: Document[] = [];

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isPersistedUuid(id: string): boolean {
  return UUID_PATTERN.test(id);
}

interface AppContextType {
  chats: AppChat[];
  documents: Document[];
  bookmarks: AppBookmark[];
  chatsLoading: boolean;
  documentsLoading: boolean;
  bookmarksLoading: boolean;
  currentChatId: string | null;
  setCurrentChatId: (id: string | null) => void;
  createChat: (title?: string, documentIds?: string[]) => string;
  createChatOnServer: (
    title: string,
    documentIds: string[],
    replaceId?: string | null,
  ) => Promise<AppChat>;
  renameChat: (id: string, title: string) => void;
  updateChatDocuments: (id: string, documentIds: string[]) => void;
  togglePinChat: (id: string) => void;
  deleteChat: (id: string) => void;
  createBookmark: (input: {
    name: string;
    description?: string;
    attachToChatId?: string | null;
  }) => Promise<AppBookmark>;
  updateBookmark: (id: string, patch: UpdateBookmarkBody) => Promise<AppBookmark>;
  deleteBookmark: (id: string) => Promise<void>;
  toggleChatBookmark: (chatId: string, bookmarkId: string) => void;
  moveBookmark: (id: string, direction: -1 | 1) => void;
  addDocument: (doc: Document) => void;
  replaceDocument: (oldId: string, doc: Document) => void;
  updateDocument: (id: string, patch: Partial<Document>) => void;
  updateDocumentStatus: (id: string, status: DocumentStatus, error?: string | null) => void;
  discardDocument: (id: string) => void;
  removeDocument: (id: string) => void;
  simulateIngestion: (docId: string) => Promise<void>;
}

const AppContext = createContext<AppContextType | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [chats, setChats] = useState<AppChat[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("contexta_chats");
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) {
            return parsed.filter((c: AppChat) => !LEGACY_MOCK_CHAT_IDS.has(c.id));
          }
        }
      } catch {
        // ignore storage errors
      }
    }
    return INITIAL_CHATS;
  });

  const [documents, setDocuments] = useState<Document[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("contexta_documents");
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) {
            return parsed.filter((d: Document) => !LEGACY_MOCK_DOC_IDS.has(d.id));
          }
        }
      } catch {
        // ignore storage errors
      }
    }
    return INITIAL_DOCUMENTS;
  });

  const [currentChatId, setCurrentChatIdState] = useState<string | null>(null);
  const [bookmarks, setBookmarks] = useState<AppBookmark[]>([]);
  const [chatsLoading, setChatsLoading] = useState(true);
  const [documentsLoading, setDocumentsLoading] = useState(true);
  const [bookmarksLoading, setBookmarksLoading] = useState(true);
  const localChatSeqRef = useRef(0);
  const signedOutRef = useRef(false);

  // Sync to localStorage unless the user has signed out or session cleared.
  useEffect(() => {
    if (signedOutRef.current) return;
    try {
      localStorage.setItem("contexta_chats", JSON.stringify(chats));
    } catch {
      // ignore storage errors
    }
  }, [chats]);

  useEffect(() => {
    if (signedOutRef.current) return;
    try {
      localStorage.setItem("contexta_documents", JSON.stringify(documents));
    } catch {
      // ignore storage errors
    }
  }, [documents]);

  // Fetch initial chats and documents if backend is reachable
  useEffect(() => {
    let cancelled = false;
    signedOutRef.current = false;
    const controller = new AbortController();
    const isAborted = () =>
      cancelled || signedOutRef.current || controller.signal.aborted;
    const unsubscribe = onContextaStorageCleared(() => {
      signedOutRef.current = true;
      controller.abort();
    });

    chatsApi
      .list({ signal: controller.signal })
      .then((serverChats) => {
        if (isAborted()) return;
        if (serverChats && serverChats.length > 0) {
          setChats(serverChats);
          setCurrentChatIdState(serverChats[0].id);
        }
      })
      .catch(() => {
        // Backend offline or aborted, keep local state
      })
      .finally(() => {
        if (!isAborted()) setChatsLoading(false);
      });

    documentsApi
      .list({ signal: controller.signal })
      .then((serverDocs) => {
        if (isAborted()) return;
        if (Array.isArray(serverDocs)) {
          setDocuments(serverDocs);
        }
      })
      .catch(() => {
        // Backend offline or aborted, keep local state
      })
      .finally(() => {
        if (!isAborted()) setDocumentsLoading(false);
      });

    bookmarksApi
      .list({ signal: controller.signal })
      .then((serverBookmarks) => {
        if (isAborted()) return;
        if (Array.isArray(serverBookmarks)) {
          setBookmarks(serverBookmarks);
        }
      })
      .catch(() => {
        // Bookmarks are optional until the backend answers.
      })
      .finally(() => {
        if (!isAborted()) setBookmarksLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
      unsubscribe();
    };
  }, []);

  const createChat = useCallback((title = "New conversation", documentIds: string[] = []): string => {
    localChatSeqRef.current += 1;
    const id = `chat-${Date.now()}-${localChatSeqRef.current}`;
    const now = new Date().toISOString();
    const newChat: AppChat = {
      id,
      userId: null,
      title,
      pinned: false,
      bookmarkIds: [],
      documentIds,
      createdAt: now,
      updatedAt: now,
    };
    setChats((prev) => [newChat, ...prev]);
    setCurrentChatIdState(id);
    return id;
  }, []);

  /**
   * Creates the chat on the API and replaces the optimistic local row, so
   * messages sent afterwards use a persisted chat id and can be reloaded.
   */
  const createChatOnServer = useCallback(
    async (title: string, documentIds: string[], replaceId?: string | null): Promise<AppChat> => {
      if (replaceId) {
        const existing = chats.find((c) => c.id === replaceId);
        if (existing && isPersistedUuid(existing.id)) {
          if (documentIds.length > 0) {
            await chatsApi.addDocuments(existing.id, documentIds).catch(() => {});
          }
          return existing;
        }
      }
      const created = await chatsApi.create({ title, documentIds });
      const chat: AppChat = {
        ...created,
        userId: created.userId ?? null,
        documentIds: Array.isArray(created.documentIds) ? created.documentIds : documentIds,
        bookmarkIds: Array.isArray(created.bookmarkIds) ? created.bookmarkIds : [],
      };
      setChats((prev) => [
        chat,
        ...prev.filter((c) => c.id !== chat.id && c.id !== replaceId),
      ]);
      setCurrentChatIdState(chat.id);
      return chat;
    },
    [chats],
  );

  const renameChat = useCallback((id: string, title: string) => {
    setChats((prev) =>
      prev.map((c) => (c.id === id ? { ...c, title, updatedAt: new Date().toISOString() } : c)),
    );
    try {
      chatsApi.patch(id, { title }).catch(() => {});
    } catch {
      // ignore
    }
  }, []);

  const updateChatDocuments = useCallback((id: string, documentIds: string[]) => {
    const previous = chats.find((c) => c.id === id)?.documentIds ?? [];
    const added = documentIds.filter((docId) => !previous.includes(docId));
    const removed = previous.filter((docId) => !documentIds.includes(docId));

    setChats((prev) =>
      prev.map((c) => (c.id === id ? { ...c, documentIds, updatedAt: new Date().toISOString() } : c)),
    );

    // Phase 9: keep the server link table in sync. Local-only chats keep
    // working because the API call is best-effort.
    if (added.length > 0) {
      chatsApi.addDocuments(id, added).catch(() => {});
    }
    for (const documentId of removed) {
      chatsApi.removeDocument(id, documentId).catch(() => {});
    }
  }, [chats]);

  const togglePinChat = useCallback((id: string) => {
    setChats((prev) =>
      prev.map((c) => {
        if (c.id === id) {
          const nextPinned = !c.pinned;
          try {
            chatsApi.patch(id, { pinned: nextPinned }).catch(() => {});
          } catch {
            // ignore
          }
          return { ...c, pinned: nextPinned, updatedAt: new Date().toISOString() };
        }
        return c;
      }),
    );
  }, []);

  const createBookmark = useCallback(
    async (input: {
      name: string;
      description?: string;
      attachToChatId?: string | null;
    }): Promise<AppBookmark> => {
      const chatId =
        input.attachToChatId && isPersistedUuid(input.attachToChatId)
          ? input.attachToChatId
          : undefined;
      const created = await bookmarksApi.create({
        name: input.name,
        description: input.description,
        chatId,
      });
      setBookmarks((prev) =>
        [...prev.filter((bookmark) => bookmark.id !== created.id), created].sort(
          (a, b) => a.position - b.position,
        ),
      );
      if (chatId) {
        setChats((prev) =>
          prev.map((chat) =>
            chat.id === chatId
              ? {
                  ...chat,
                  bookmarkIds: Array.from(
                    new Set([...(chat.bookmarkIds ?? []), created.id]),
                  ),
                }
              : chat,
          ),
        );
      }
      return created;
    },
    [],
  );

  const updateBookmark = useCallback(
    async (id: string, patch: UpdateBookmarkBody): Promise<AppBookmark> => {
      const updated = await bookmarksApi.update(id, patch);
      setBookmarks((prev) =>
        prev
          .map((bookmark) => (bookmark.id === id ? updated : bookmark))
          .sort((a, b) => a.position - b.position),
      );
      return updated;
    },
    [],
  );

  const deleteBookmark = useCallback(async (id: string): Promise<void> => {
    await bookmarksApi.remove(id);
    setBookmarks((prev) => prev.filter((bookmark) => bookmark.id !== id));
    setChats((prev) =>
      prev.map((chat) => ({
        ...chat,
        bookmarkIds: (chat.bookmarkIds ?? []).filter(
          (bookmarkId) => bookmarkId !== id,
        ),
      })),
    );
  }, []);

  const toggleChatBookmark = useCallback(
    (chatId: string, bookmarkId: string) => {
      const chat = chats.find((row) => row.id === chatId);
      const current = chat?.bookmarkIds ?? [];
      const adding = !current.includes(bookmarkId);
      const next = adding
        ? [...current, bookmarkId]
        : current.filter((id) => id !== bookmarkId);

      setChats((prev) =>
        prev.map((row) =>
          row.id === chatId ? { ...row, bookmarkIds: next } : row,
        ),
      );
      setBookmarks((prev) =>
        prev.map((bookmark) =>
          bookmark.id === bookmarkId
            ? {
                ...bookmark,
                count: Math.max(0, bookmark.count + (adding ? 1 : -1)),
              }
            : bookmark,
        ),
      );

      if (isPersistedUuid(chatId)) {
        bookmarksApi.setChatBookmarks(chatId, next).catch(() => {});
      }
    },
    [chats],
  );

  const moveBookmark = useCallback(
    (id: string, direction: -1 | 1) => {
      const ordered = [...bookmarks].sort((a, b) => a.position - b.position);
      const index = ordered.findIndex((bookmark) => bookmark.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= ordered.length) return;

      const next = [...ordered];
      const [moved] = next.splice(index, 1);
      if (!moved) return;
      next.splice(target, 0, moved);

      const withPositions = next.map((bookmark, position) => ({
        ...bookmark,
        position,
      }));
      setBookmarks(withPositions);
      for (const bookmark of withPositions) {
        const before = bookmarks.find((row) => row.id === bookmark.id);
        if (before && before.position !== bookmark.position) {
          bookmarksApi
            .update(bookmark.id, { position: bookmark.position })
            .catch(() => {});
        }
      }
    },
    [bookmarks],
  );

  const deleteChat = useCallback((id: string) => {
    setChats((prev) => prev.filter((c) => c.id !== id));
    setCurrentChatIdState((curr) => {
      if (curr === id) {
        return null;
      }
      return curr;
    });
    try {
      chatsApi.remove(id).catch(() => {});
    } catch {
      // ignore
    }
  }, []);

  const addDocument = useCallback((doc: Document) => {
    setDocuments((prev) => (prev.some((d) => d.id === doc.id) ? prev : [doc, ...prev]));
  }, []);

  const replaceDocument = useCallback((oldId: string, doc: Document) => {
    setDocuments((prev) => {
      const withoutDup = prev.filter((d) => d.id !== doc.id || d.id === oldId);
      const found = withoutDup.some((d) => d.id === oldId);
      if (!found) return [doc, ...withoutDup];
      return withoutDup.map((d) => (d.id === oldId ? doc : d));
    });
  }, []);

  const updateDocument = useCallback((id: string, patch: Partial<Document>) => {
    setDocuments((prev) =>
      prev.map((d) => (d.id === id ? { ...d, ...patch } : d)),
    );
  }, []);

  const updateDocumentStatus = useCallback(
    (id: string, status: DocumentStatus, error?: string | null) => {
      setDocuments((prev) =>
        prev.map((d) =>
          d.id === id ? { ...d, status, error: error !== undefined ? error : d.error } : d,
        ),
      );
    },
    [],
  );

  const discardDocument = useCallback((id: string) => {
    setDocuments((prev) => prev.filter((d) => d.id !== id));
    removeLocalDocumentIndex(id);
  }, []);

  const removeDocument = useCallback((id: string) => {
    setDocuments((prev) => prev.filter((d) => d.id !== id));
    removeLocalDocumentIndex(id);
    try {
      documentsApi.remove(id).catch(() => {});
    } catch {
      // ignore
    }
  }, []);

  // Simulates realistic background ingestion stages: queued -> parsing -> embedding -> ready
  const simulateIngestion = useCallback(
    async (docId: string) => {
      const steps: DocumentStatus[] = ["parsing", "embedding", "ready"];
      for (const step of steps) {
        await new Promise((r) => setTimeout(r, 1800));
        updateDocumentStatus(docId, step);
      }
    },
    [updateDocumentStatus],
  );

  return (
    <AppContext.Provider
      value={{
        chats,
        documents,
        bookmarks,
        chatsLoading,
        documentsLoading,
        bookmarksLoading,
        currentChatId,
        setCurrentChatId: setCurrentChatIdState,
        createChat,
        createChatOnServer,
        renameChat,
        updateChatDocuments,
        togglePinChat,
        deleteChat,
        createBookmark,
        updateBookmark,
        deleteBookmark,
        toggleChatBookmark,
        moveBookmark,
        addDocument,
        replaceDocument,
        updateDocument,
        updateDocumentStatus,
        discardDocument,
        removeDocument,
        simulateIngestion,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useApp must be used within an AppProvider");
  }
  return ctx;
}
