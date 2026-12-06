"use client";

import {
  createContext,
  useContext,
  useCallback,
  useState,
  useEffect,
  type ReactNode,
} from "react";
import { type Document, type DocumentStatus } from "@contexta/shared";
import { type AppChat } from "@/lib/types";
import { chatsApi, documentsApi } from "@/lib/api";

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

interface AppContextType {
  chats: AppChat[];
  documents: Document[];
  currentChatId: string | null;
  setCurrentChatId: (id: string | null) => void;
  createChat: (title?: string, documentIds?: string[]) => string;
  renameChat: (id: string, title: string) => void;
  updateChatDocuments: (id: string, documentIds: string[]) => void;
  togglePinChat: (id: string) => void;
  deleteChat: (id: string) => void;
  addDocument: (doc: Document) => void;
  updateDocumentStatus: (id: string, status: DocumentStatus, error?: string | null) => void;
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

  // Sync to localStorage
  useEffect(() => {
    try {
      localStorage.setItem("contexta_chats", JSON.stringify(chats));
    } catch {
      // ignore storage errors
    }
  }, [chats]);

  useEffect(() => {
    try {
      localStorage.setItem("contexta_documents", JSON.stringify(documents));
    } catch {
      // ignore storage errors
    }
  }, [documents]);

  // Fetch initial chats and documents if backend is reachable
  useEffect(() => {
    chatsApi
      .list()
      .then((serverChats) => {
        if (serverChats && serverChats.length > 0) {
          setChats(serverChats);
          setCurrentChatIdState(serverChats[0].id);
        }
      })
      .catch(() => {
        // Backend offline, keep local state
      });

    documentsApi
      .list()
      .then((serverDocs) => {
        if (serverDocs && serverDocs.length > 0) {
          setDocuments(serverDocs);
        }
      })
      .catch(() => {
        // Backend offline, keep local state
      });
  }, []);

  const createChat = useCallback((title = "New conversation", documentIds: string[] = []): string => {
    const id = `chat-${Date.now()}`;
    const now = new Date().toISOString();
    const newChat: AppChat = {
      id,
      userId: null,
      title,
      pinned: false,
      documentIds,
      createdAt: now,
      updatedAt: now,
    };
    setChats((prev) => [newChat, ...prev]);
    setCurrentChatIdState(id);

    try {
      chatsApi.create({ title, documentIds }).catch(() => {});
    } catch {
      // ignore
    }
    return id;
  }, []);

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

  const removeDocument = useCallback((id: string) => {
    setDocuments((prev) => prev.filter((d) => d.id !== id));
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
        currentChatId,
        setCurrentChatId: setCurrentChatIdState,
        createChat,
        renameChat,
        updateChatDocuments,
        togglePinChat,
        deleteChat,
        addDocument,
        updateDocumentStatus,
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
