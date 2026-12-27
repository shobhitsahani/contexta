"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  DEFAULT_MODELS,
  LIMITS,
  type Document as ContextaDoc,
  type LlmKey,
  type Message,
  type MessageSource,
  type WebSource,
} from "@contexta/shared";
import { ArrowDown, Sparkles } from "lucide-react";
import { toast } from "sonner";
import {
  accountApi,
  documentsApi,
  messagesApi,
  settingsApi,
  usageApi,
  type MessageSendOptions,
} from "@/lib/api";
import { useApp } from "@/context/app-context";
import { useUi } from "@/components/ui-context";
import { ChatMessage, KeyRequiredCard } from "@/components/chat/chat-message";
import { Composer, type PendingFile } from "@/components/chat/composer";
import { SelectionAskPopover } from "@/components/chat/selection-ask-popover";
import { DropOverlay } from "@/components/chat/drop-overlay";
import { MessageSkeleton } from "@/components/chat/skeletons";
import { QuotaChip } from "@/components/chat/quota-chip";
import { DocumentsPanel } from "@/components/documents/documents-panel";
import { DocumentTextDrawer } from "@/components/documents/document-text-drawer";
import { PrivacyDialog } from "@/components/privacy-dialog";
import { ServerBusyBanner } from "@/components/banners";
import { TopBar } from "@/components/workspace/top-bar";
import {
  MODEL_PROVIDERS,
  type ModelProviderEntry,
} from "@/components/workspace/model-catalog";
import { type CitationSource } from "@/lib/citations";
import { getMockReply } from "@/lib/mock-replies";
import { usePreferences } from "@/lib/preferences";
import {
  answerTag,
  extractWebSearchQuery,
  isWebAnswer,
  isWebSearchRequest,
} from "@/lib/message-content";
import {
  classifyUploadError,
  isPersistedUuid,
  pollDocumentUntilDone,
} from "@/lib/document-flow";
import {
  extractTextFromFile,
  getLocalDocumentChunks,
  removeLocalDocumentIndex,
  saveLocalDocumentIndex,
} from "@/lib/local-doc-index";
import { validateDocumentFile } from "@/lib/file-validation";
import { isByokRequired, messageForCode, messageForError } from "@/lib/error-messages";
import { onContextaStorageCleared } from "@/lib/storage";
import { cn } from "@/lib/utils";

const MESSAGES_STORE_KEY = "contexta_messages_store";

interface UsageState {
  freeTokensRemaining: number;
  freeQuestionsRemaining?: number;
  freeQuestionsCap?: number;
  hasOwnKey: boolean;
  keyRequired: boolean;
  serverStatus?: "ok" | "busy";
}

function toUiMessage(raw: Record<string, unknown>): Message {
  return {
    id: String(raw.id ?? ""),
    chatId: String(raw.chatId ?? ""),
    role: raw.role === "user" ? "user" : "assistant",
    kind: (raw.kind as Message["kind"]) ?? undefined,
    statusTag: (raw.statusTag as Message["statusTag"]) ?? null,
    parentMessageId: (raw.parentMessageId as string | null) ?? null,
    content: typeof raw.content === "string" ? raw.content : "",
    sources: Array.isArray(raw.sources) ? (raw.sources as MessageSource[]) : [],
    webSources: Array.isArray(raw.webSources) ? (raw.webSources as WebSource[]) : [],
    tokensIn: Number(raw.tokensIn ?? 0),
    tokensOut: Number(raw.tokensOut ?? 0),
    usedFreeBudget: Boolean(raw.usedFreeBudget),
    createdAt:
      typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
  };
}

function readStoredMessages(): Record<string, Message[]> {
  if (typeof window === "undefined") return {};
  try {
    const stored = localStorage.getItem(MESSAGES_STORE_KEY);
    if (!stored) return {};
    const parsed = JSON.parse(stored);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function Workspace() {
  const params = useParams();
  const router = useRouter();
  const routeChatId =
    typeof params?.chatId === "string" ? (params.chatId as string) : undefined;

  const {
    chats,
    documents,
    documentsLoading,
    currentChatId,
    setCurrentChatId,
    createChat,
    createChatOnServer,
    renameChat,
    togglePinChat,
    updateChatDocuments,
    addDocument,
    replaceDocument,
    updateDocument,
    discardDocument,
    simulateIngestion,
  } = useApp();
  const { setApiKeyOpen, setOutOfQuestionsOpen, setSidebarView, setSidebarCollapsed } = useUi();

  React.useEffect(() => {
    if (routeChatId) setCurrentChatId(routeChatId);
  }, [routeChatId, setCurrentChatId]);

  const activeChatId = routeChatId || currentChatId || chats[0]?.id || "";
  const activeChat =
    chats.find((chat) => chat.id === activeChatId) ||
    (routeChatId ? undefined : chats[0]);

  const activeChatIdRef = React.useRef(activeChatId);
  React.useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);

  const [messagesByChat, setMessagesByChat] =
    React.useState<Record<string, Message[]>>(readStoredMessages);
  const signedOutRef = React.useRef(false);
  React.useEffect(() => {
    signedOutRef.current = false;
    return onContextaStorageCleared(() => {
      signedOutRef.current = true;
    });
  }, []);
  React.useEffect(() => {
    if (signedOutRef.current) return;
    try {
      if (Object.keys(messagesByChat).length > 0) {
        localStorage.setItem(MESSAGES_STORE_KEY, JSON.stringify(messagesByChat));
      }
    } catch {
      // Storage may be full or disabled; the in-memory thread still works.
    }
  }, [messagesByChat]);

  const messages = React.useMemo(
    () => messagesByChat[activeChatId] ?? [],
    [messagesByChat, activeChatId],
  );

  const [historyLoading, setHistoryLoading] = React.useState(false);
  const loadedHistoryRef = React.useRef<Set<string>>(new Set());

  React.useEffect(() => {
    if (!activeChatId) return;
    if (!isPersistedUuid(activeChatId)) {
      setHistoryLoading(false);
      return;
    }
    if (loadedHistoryRef.current.has(activeChatId)) return;

    loadedHistoryRef.current.add(activeChatId);
    let cancelled = false;
    setHistoryLoading(true);
    messagesApi
      .history(activeChatId)
      .then((res) => {
        if (cancelled) return;
        const rows = (res.messages ?? []).map((row) =>
          toUiMessage(row as Record<string, unknown>),
        );
        if (rows.length > 0) {
          setMessagesByChat((prev) => ({ ...prev, [activeChatId]: rows }));
        }
      })
      .catch(() => {
        loadedHistoryRef.current.delete(activeChatId);
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeChatId]);

  // Usage and quota ----------------------------------------------------
  const [usage, setUsage] = React.useState<UsageState | null>(null);
  const [serverBusy, setServerBusy] = React.useState(false);
  const [selectedProviderId, setSelectedProviderId] = React.useState("google");
  const [activeModelLabel, setActiveModelLabel] = React.useState<string>(DEFAULT_MODELS.gemini);
  const [providerLabel, setProviderLabel] = React.useState("Google");
  const [savedKeys, setSavedKeys] = React.useState<LlmKey[]>([]);
  const [modelSuggestions, setModelSuggestions] = React.useState<Record<string, string[]>>({});

  const resolveProviderEntry = React.useCallback((key: LlmKey): ModelProviderEntry | undefined => {
    if (key.provider === "openai_compatible" && key.baseUrl) {
      const normalized = key.baseUrl.toLowerCase();
      const matched = MODEL_PROVIDERS.find(
        (p) =>
          p.llmProvider === "openai_compatible" &&
          p.defaultBaseUrl &&
          normalized.startsWith(p.defaultBaseUrl.replace(/\/v1$/, "")),
      );
      if (matched) return matched;
    }
    return MODEL_PROVIDERS.find((p) => p.llmProvider === key.provider);
  }, []);

  const refreshUsage = React.useCallback(() => {
    usageApi
      .get()
      .then((res) => {
        setUsage({
          freeTokensRemaining: res.freeTokensRemaining,
          freeQuestionsRemaining: res.freeQuestionsRemaining,
          freeQuestionsCap: res.freeQuestionsCap,
          hasOwnKey: res.hasOwnKey,
          keyRequired: res.keyRequired,
          serverStatus: res.serverStatus,
        });
        setServerBusy(res.serverStatus === "busy" && !res.hasOwnKey);
        if (res.hasOwnKey) {
          settingsApi
            .getLlmKey()
            .then((llm) => {
              setSavedKeys(llm.keys ?? []);
              setModelSuggestions(llm.suggestions ?? {});
              const first = llm.keys?.[0];
              if (first?.model) setActiveModelLabel(first.model);
              if (first) {
                const matched = resolveProviderEntry(first);
                if (matched) {
                  setSelectedProviderId(matched.id);
                  setProviderLabel(matched.name);
                }
              }
            })
            .catch(() => {
              // Keep default label if key list fails.
            });
        } else {
          setSavedKeys([]);
        }
      })
      .catch(() => {
        // Offline: leave the last known quota in place.
      });
  }, [resolveProviderEntry]);

  const handleSelectModel = React.useCallback(
    (provider: ModelProviderEntry, model: string) => {
      setSelectedProviderId(provider.id);
      setActiveModelLabel(model);
      setProviderLabel(provider.name);
      const hasMatchingKey = savedKeys.some((k) => k.provider === provider.llmProvider);
      if (provider.llmProvider !== "gemini" && !hasMatchingKey) {
        toast.info(
          `Selected ${model}. Click the key icon next to ${provider.name} to set your API key.`,
        );
      }
    },
    [savedKeys],
  );

  React.useEffect(() => {
    refreshUsage();
    const onChange = () => refreshUsage();
    window.addEventListener("contexta:usage-changed", onChange);
    return () => window.removeEventListener("contexta:usage-changed", onChange);
  }, [refreshUsage]);

  const remaining = usage?.freeQuestionsRemaining ?? null;
  const hasOwnKey = usage?.hasOwnKey === true;
  const keyBlocked = Boolean(
    (usage?.keyRequired || usage?.serverStatus === "busy" || serverBusy) && !hasOwnKey,
  );
  const blockedReason = keyBlocked
    ? "The free service is busy. Add your own key to continue."
    : remaining === 0
      ? "You have used your free questions. Add your own key to continue."
      : null;

  // Documents attached to this chat -----------------------------------
  const [attachedDocIds, setAttachedDocIds] = React.useState<string[]>([]);
  const documentKey = (activeChat?.documentIds ?? []).join(",");

  React.useEffect(() => {
    setAttachedDocIds(activeChat?.documentIds ?? []);
  }, [activeChatId, documentKey]);

  const attachedDocs = React.useMemo(
    () => documents.filter((doc) => attachedDocIds.includes(doc.id)),
    [documents, attachedDocIds],
  );
  const hasReadyDocument = attachedDocs.some((doc) => doc.status === "ready");
  const documentsLimit = hasOwnKey
    ? LIMITS.MAX_DOCS_PER_CHAT_BYOK
    : LIMITS.MAX_DOCS_PER_CHAT_FREE;

  const [textDocument, setTextDocument] = React.useState<ContextaDoc | null>(null);
  const [textValue, setTextValue] = React.useState("");
  const [textHighlight, setTextHighlight] = React.useState<string | undefined>(undefined);

  const openDocumentText = (doc: ContextaDoc, highlight?: string) => {
    setTextDocument(doc);
    const text = getLocalDocumentChunks(doc.id)
      .map((chunk) => chunk.content)
      .join("\n\n");
    setTextValue(text);
    setTextHighlight(highlight);
  };

  const handleJumpToSource = (source: CitationSource) => {
    if (!source.documentId) return;
    const doc = documents.find((candidate) => candidate.id === source.documentId);
    if (doc) openDocumentText(doc, source.snippet);
  };

  const detachDocument = (doc: ContextaDoc) => {
    const next = attachedDocIds.filter((id) => id !== doc.id);
    setAttachedDocIds(next);
    updateChatDocuments(activeChatIdRef.current, next);
    toast.success(`"${doc.name}" removed from this chat`);
  };

  // Uploads -----------------------------------------------------------
  const [pendingFiles, setPendingFiles] = React.useState<PendingFile[]>([]);
  const [privacyOpen, setPrivacyOpen] = React.useState(false);
  const privacyConsentRef = React.useRef<boolean | null>(null);
  const pendingPrivacyFilesRef = React.useRef<File[]>([]);
  const fileByIdRef = React.useRef<Map<string, File>>(new Map());
  const cancelledRef = React.useRef<Set<string>>(new Set());
  const uploadTimersRef = React.useRef<
    Map<string, { current: ReturnType<typeof setInterval> | null }>
  >(new Map());
  const readyTimersRef = React.useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const uploadInputRef = React.useRef<HTMLInputElement>(null);
  const messagesListRef = React.useRef<HTMLDivElement>(null);
  const uploadSeqRef = React.useRef(0);

  React.useEffect(() => {
    return () => {
      for (const timer of uploadTimersRef.current.values()) {
        if (timer.current) clearInterval(timer.current);
      }
      for (const timer of readyTimersRef.current) clearTimeout(timer);
    };
  }, []);

  const patchPending = React.useCallback(
    (id: string, patch: Partial<PendingFile>) => {
      setPendingFiles((prev) =>
        prev.map((file) => (file.id === id ? { ...file, ...patch } : file)),
      );
    },
    [],
  );

  const removePending = React.useCallback((id: string) => {
    setPendingFiles((prev) => prev.filter((file) => file.id !== id));
  }, []);

  const attachDocument = React.useCallback((id: string) => {
    const chatId = activeChatIdRef.current;
    setAttachedDocIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      updateChatDocuments(chatId, next);
      return next;
    });
  }, [updateChatDocuments]);

  const markReady = React.useCallback(
    (id: string, name: string) => {
      patchPending(id, { status: "ready", error: null });
      attachDocument(id);
      toast.success(`"${name}" is ready`);
      const timer = setTimeout(() => {
        removePending(id);
        readyTimersRef.current.delete(timer);
      }, 1400);
      readyTimersRef.current.add(timer);
    },
    [attachDocument, patchPending, removePending],
  );

  const uploadOne = React.useCallback(
    async (file: File): Promise<string | null> => {
      uploadSeqRef.current += 1;
      const tempId = `upload-${Date.now()}-${uploadSeqRef.current}`;
      const ext = file.name.split(".").pop()?.toLowerCase();
      const newDoc: ContextaDoc = {
        id: tempId,
        userId: null,
        name: file.name,
        mime:
          file.type ||
          (ext === "pdf"
            ? "application/pdf"
            : ext === "docx"
              ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              : "text/plain"),
        sizeBytes: file.size,
        status: "uploaded",
        pageCount: ext === "pdf" ? undefined : 1,
        isDemo: false,
        summaryStatus: "pending",
        createdAt: new Date().toISOString(),
      };

      addDocument(newDoc);
      fileByIdRef.current.set(tempId, file);
      setPendingFiles((prev) => [
        ...prev,
        { id: tempId, name: file.name, size: file.size, status: "reading" },
      ]);

      try {
        const created = await documentsApi.upload(file);
        const realId = created.id || tempId;
        removeLocalDocumentIndex(tempId);
        removeLocalDocumentIndex(realId);
        replaceDocument(tempId, {
          ...newDoc,
          id: realId,
          status: created.status,
        });
        fileByIdRef.current.set(realId, file);
        setPendingFiles((prev) =>
          prev.map((entry) => (entry.id === tempId ? { ...entry, id: realId } : entry)),
        );

        // Keep a local preview for "View text". The server still owns the
        // canonical extraction; this is a convenience copy.
        void extractTextFromFile(file)
          .then((text) => {
            if (text) saveLocalDocumentIndex(realId, text);
          })
          .catch(() => {});

        const timerRef: { current: ReturnType<typeof setInterval> | null } = {
          current: null,
        };
        uploadTimersRef.current.set(realId, timerRef);

        const outcome = await pollDocumentUntilDone({
          id: realId,
          timerRef,
          onUpdate: (updated) => {
            if (cancelledRef.current.has(realId)) return;
            updateDocument(realId, {
              status: updated.status,
              error: updated.error,
              pageCount: updated.pageCount,
              summaryStatus: updated.summaryStatus,
            });
          },
          onReady: () => {
            if (cancelledRef.current.has(realId)) return;
            markReady(realId, file.name);
          },
          onFailed: (message) => {
            if (cancelledRef.current.has(realId)) return;
            patchPending(realId, { status: "failed", error: message });
            toast.error(message);
          },
        });

        uploadTimersRef.current.delete(realId);
        return outcome === "ready" ? realId : null;
      } catch (error) {
        const classified = classifyUploadError(error);
        if (classified.kind === "privacy") {
          removePending(tempId);
          discardDocument(tempId);
          fileByIdRef.current.delete(tempId);
          privacyConsentRef.current = false;
          pendingPrivacyFilesRef.current = [file];
          setPrivacyOpen(true);
          return null;
        }

        if (classified.kind === "http") {
          patchPending(tempId, { status: "failed", error: classified.message });
          discardDocument(tempId);
          toast.error(classified.message);
          return null;
        }

        // Offline fallback: read locally so the demo still works.
        try {
          const extractedText = await extractTextFromFile(file);
          if (extractedText) saveLocalDocumentIndex(tempId, extractedText);
          patchPending(tempId, { status: "reading", error: null });
          await simulateIngestion(tempId);
          markReady(tempId, file.name);
          return tempId;
        } catch {
          patchPending(tempId, { status: "failed", error: classified.message });
          discardDocument(tempId);
          toast.error(classified.message);
          return null;
        }
      }
    },
    [addDocument, discardDocument, markReady, patchPending, removePending, replaceDocument, simulateIngestion, updateDocument],
  );

  const queueUploads = React.useCallback(
    async (files: File[]) => {
      for (const file of files) {
        await uploadOne(file);
      }
    },
    [uploadOne],
  );

  const requestUploads = React.useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;

      const invalid: string[] = [];
      const valid = files.filter((file) => {
        const error = validateDocumentFile(file);
        if (error) invalid.push(error);
        return error === null;
      });
      for (const message of invalid) toast.error(message);
      if (valid.length === 0) return;

      const slots = documentsLimit - attachedDocIds.length;
      if (slots <= 0) {
        toast.error(
          `This chat already has ${documentsLimit} documents. Remove one before adding another.`,
        );
        return;
      }
      const accepted = valid.slice(0, slots);
      if (valid.length > slots) {
        toast.error(`This chat allows ${documentsLimit} documents. Some files were skipped.`);
      }

      if (privacyConsentRef.current === null) {
        try {
          const me = await accountApi.me();
          privacyConsentRef.current = Boolean(me.user.privacyConsentAt) || hasOwnKey;
        } catch {
          // Let the server decide when the profile cannot be loaded.
          privacyConsentRef.current = true;
        }
      }
      if (!privacyConsentRef.current) {
        pendingPrivacyFilesRef.current = accepted;
        setPrivacyOpen(true);
        return;
      }
      await queueUploads(accepted);
    },
    [attachedDocIds.length, documentsLimit, hasOwnKey, queueUploads],
  );

  const handlePrivacyAccepted = () => {
    privacyConsentRef.current = true;
    const files = pendingPrivacyFilesRef.current;
    pendingPrivacyFilesRef.current = [];
    if (files.length > 0) void queueUploads(files);
  };

  const handleRemovePending = (id: string) => {
    const entry = pendingFiles.find((file) => file.id === id);
    if (entry?.status === "reading") {
      cancelledRef.current.add(id);
      const timer = uploadTimersRef.current.get(id);
      if (timer?.current) clearInterval(timer.current);
      uploadTimersRef.current.delete(id);
      discardDocument(id);
    }
    removePending(id);
  };

  const handleRetryPending = (id: string) => {
    const file = fileByIdRef.current.get(id);
    if (!file) return;
    cancelledRef.current.add(id);
    discardDocument(id);
    removePending(id);
    void uploadOne(file);
  };

  // Streaming ---------------------------------------------------------
  const [streamingMessageId, setStreamingMessageId] = React.useState<string | null>(
    null,
  );
  const [webSearchingId, setWebSearchingId] = React.useState<string | null>(null);
  const [webSearchEnabled, setWebSearchEnabled] = React.useState(false);
  const [failedIds, setFailedIds] = React.useState<Set<string>>(() => new Set());
  const [keyRequiredIds, setKeyRequiredIds] = React.useState<Set<string>>(() => new Set());
  const abortRef = React.useRef<AbortController | null>(null);
  const sendingRef = React.useRef(false);

  const patchMessage = React.useCallback(
    (chatId: string, id: string, updater: (message: Message) => Message) => {
      setMessagesByChat((prev) => ({
        ...prev,
        [chatId]: (prev[chatId] ?? []).map((message) =>
          message.id === id ? updater(message) : message,
        ),
      }));
    },
    [],
  );

  const finishStream = React.useCallback(() => {
    setStreamingMessageId(null);
    setWebSearchingId(null);
    abortRef.current = null;
  }, []);

  const markFailed = React.useCallback((id: string) => {
    setFailedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  const clearFailed = React.useCallback((id: string) => {
    setFailedIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const markKeyRequired = React.useCallback((id: string) => {
    setKeyRequiredIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  const clearKeyRequired = React.useCallback((id: string) => {
    setKeyRequiredIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const simulateLocalStream = React.useCallback(
    async (chatId: string, assistantId: string, content: string, sources: MessageSource[]) => {
      const words = content.split(/(\s+)/);
      let acc = "";
      for (const word of words) {
        if (!abortRef.current) break;
        await new Promise((resolve) => setTimeout(resolve, 12));
        acc += word;
        patchMessage(chatId, assistantId, (message) => ({ ...message, content: acc }));
      }
      if (!abortRef.current) return;
      patchMessage(chatId, assistantId, (message) => ({ ...message, sources }));
      finishStream();
    },
    [finishStream, patchMessage],
  );

  const streamAnswer = React.useCallback(
    async (
      chatId: string,
      assistantId: string,
      question: string,
      snapshot: { docs: ContextaDoc[]; title: string },
    ) => {
      const controller = new AbortController();
      abortRef.current = controller;
      setStreamingMessageId(assistantId);
      clearFailed(assistantId);
      clearKeyRequired(assistantId);
      let receivedDelta = false;
      let receivedStatus = false;
      let receivedError = false;

      const opts: MessageSendOptions = {
        signal: controller.signal,
        onEvent: (event) => {
          if (event.type === "delta") {
            if (event.delta) receivedDelta = true;
            patchMessage(chatId, assistantId, (message) => ({
              ...message,
              content: message.content + event.delta,
            }));
          } else if (event.type === "sources") {
            patchMessage(chatId, assistantId, (message) => ({
              ...message,
              sources: event.sources,
            }));
          } else if (event.type === "status") {
            receivedStatus = true;
            patchMessage(chatId, assistantId, (message) => ({
              ...message,
              statusTag: event.tag,
              kind: event.tag === "NOT_IN_DOC" ? "not_in_doc" : "doc_answer",
            }));
          } else if (event.type === "done") {
            if (event.messageId) {
              patchMessage(chatId, assistantId, (message) => ({
                ...message,
                id: event.messageId as string,
              }));
            }
            if (event.offerWebSearch) {
              patchMessage(chatId, event.messageId || assistantId, (message) => ({
                ...message,
                kind: "not_in_doc",
                statusTag: "NOT_IN_DOC",
              }));
            }
            if (event.freeQuestionsRemaining === 0) {
              setOutOfQuestionsOpen(true);
            }
            refreshUsage();
          } else if (event.type === "usage") {
            patchMessage(chatId, assistantId, (message) => ({
              ...message,
              tokensIn: event.tokensIn,
              tokensOut: event.tokensOut,
            }));
          } else if (event.type === "error") {
            receivedError = true;
            const text = messageForCode(event.code, event.message);
            if (isByokRequired(event.code)) {
              if (event.code === "SERVER_BUSY_TRY_BYOK") setServerBusy(true);
              patchMessage(chatId, assistantId, (message) => ({
                ...message,
                content: `Add your own ${providerLabel} API key to send messages.`,
              }));
              markKeyRequired(assistantId);
              refreshUsage();
            } else {
              patchMessage(chatId, assistantId, (message) => ({
                ...message,
                content: message.content || text,
              }));
              markFailed(assistantId);
              toast.error(text);
            }
            finishStream();
          }
        },
        onDone: () => {
          if (!controller.signal.aborted && !receivedDelta && !receivedStatus && !receivedError) {
            patchMessage(chatId, assistantId, (message) => ({
              ...message,
              content: message.content || "That answer didn’t come through.",
            }));
            markFailed(assistantId);
          }
          finishStream();
        },
        onError: (error: unknown) => {
          if (controller.signal.aborted) return;
          const appError = error as {
            code?: string;
            status?: number;
            message?: string;
          } | null;

          if (isByokRequired(appError?.code) || appError?.status === 402) {
            if (appError?.code === "SERVER_BUSY_TRY_BYOK") setServerBusy(true);
            patchMessage(chatId, assistantId, (message) => ({
              ...message,
              content: `Add your own ${providerLabel} API key to send messages.`,
            }));
            markKeyRequired(assistantId);
            refreshUsage();
            finishStream();
            return;
          }

          // Only unpersisted offline/demo chats fall back to local canned replies;
          // persisted server chats must surface the real error so the user can retry.
          const shouldMock =
            !isPersistedUuid(chatId) &&
            (!appError?.status ||
              appError.status >= 500 ||
              appError.status === 404 ||
              appError.status === 401 ||
              Boolean(appError.message?.includes("Unable to reach")));

          if (shouldMock) {
            const mock = getMockReply(question, snapshot.docs, snapshot.title);
            void simulateLocalStream(
              chatId,
              assistantId,
              mock.content,
              mock.sources,
            );
            return;
          }

          const text = messageForError(error, "Failed to generate an answer.");
          patchMessage(chatId, assistantId, (message) => ({
            ...message,
            content: message.content || text,
          }));
          markFailed(assistantId);
          toast.error(text);
          finishStream();
        },
      };

      await messagesApi.send(chatId, { content: question }, opts);
    },
    [
      clearFailed,
      finishStream,
      markFailed,
      markKeyRequired,
      patchMessage,
      providerLabel,
      refreshUsage,
      setOutOfQuestionsOpen,
      simulateLocalStream,
    ],
  );

  const appendAssistant = React.useCallback(
    (chatId: string, assistantId: string) => {
      const assistant: Message = {
        id: assistantId,
        chatId,
        role: "assistant",
        content: "",
        sources: [],
        webSources: [],
        tokensIn: 0,
        tokensOut: 0,
        usedFreeBudget: true,
        createdAt: new Date().toISOString(),
      };
      setMessagesByChat((prev) => ({
        ...prev,
        [chatId]: [...(prev[chatId] ?? []), assistant],
      }));
    },
    [],
  );

  const ensurePersistedChat = async (): Promise<string> => {
    let chatId = activeChatId;
    if (!activeChat) {
      chatId = createChat("New chat", attachedDocIds);
    }

    const readyPersistedDocs = attachedDocs
      .filter((doc) => doc.status === "ready" && isPersistedUuid(doc.id))
      .map((doc) => doc.id);

    if (!isPersistedUuid(chatId)) {
      try {
        const created = await createChatOnServer(
          activeChat?.title || "New chat",
          readyPersistedDocs,
          activeChat?.id ?? chatId,
        );
        chatId = created.id;
        router.replace(`/dashboard/${created.id}`);
      } catch {
        // Offline or signed out: keep the local chat and use the mock answer.
        if (!chatId) chatId = createChat("New chat", attachedDocIds);
      }
    }
    return chatId;
  };

  const handleSendMessage = async (content: string) => {
    if (streamingMessageId || sendingRef.current) return;
    sendingRef.current = true;
    try {
      if (webSearchEnabled) {
        await handleDirectWebSearch(content, content);
        return;
      }

      // Explicit web-search request ("use the web", "search the web", ...):
      // run web search immediately without waiting on the globe button click.
      // Normal questions still never search the web automatically.
      if (isWebSearchRequest(content)) {
        const list = messagesByChat[activeChatId] ?? [];
        const explicitQuery = extractWebSearchQuery(content);
        if (!explicitQuery) {
          const target = [...list].reverse().find(
            (entry) =>
              entry.role === "assistant" &&
              isPersistedUuid(entry.id) &&
              !isWebAnswer(entry) &&
              (answerTag(entry) === "NOT_IN_DOC" || answerTag(entry) === "PARTIAL") &&
              !list.some(
                (other) =>
                  other.kind === "web_answer" && other.parentMessageId === entry.id,
              ),
          );
          if (target) {
            const userMessage: Message = {
              id: `msg-${Date.now()}-user`,
              chatId: activeChatId,
              role: "user",
              content,
              sources: [],
              webSources: [],
              tokensIn: Math.ceil(content.length / 4),
              tokensOut: 0,
              usedFreeBudget: false,
              createdAt: new Date().toISOString(),
            };
            setMessagesByChat((prev) => ({
              ...prev,
              [activeChatId]: [...(prev[activeChatId] ?? []), userMessage],
            }));
            void handleWebSearch(target);
            return;
          }
          const prevUser = [...list].reverse().find((entry) => entry.role === "user");
          if (!prevUser) {
            toast.info('Ask a question to look up — e.g. "use the web to find..."');
            return;
          }
          await handleDirectWebSearch(content, prevUser.content);
          return;
        }

        await handleDirectWebSearch(content, explicitQuery);
        return;
      }

      const chatId = await ensurePersistedChat();

      const userMessage: Message = {
        id: `msg-${Date.now()}-user`,
        chatId,
        role: "user",
        content,
        sources: [],
        webSources: [],
        tokensIn: Math.ceil(content.length / 4),
        tokensOut: 0,
        usedFreeBudget: false,
        createdAt: new Date().toISOString(),
      };
      const assistantId = `msg-${Date.now()}-assistant`;

      setMessagesByChat((prev) => ({
        ...prev,
        [chatId]: [...(prev[chatId] ?? []), userMessage],
      }));
      appendAssistant(chatId, assistantId);
      queueMicrotask(() => {
        void streamAnswer(chatId, assistantId, content, {
          docs: attachedDocs,
          title: activeChat?.title || "New chat",
        });
      });
    } finally {
      sendingRef.current = false;
    }
  };

  const handleRetry = (message: Message) => {
    if (streamingMessageId) return;
    const list = messagesByChat[activeChatId] ?? [];
    const index = list.findIndex((entry) => entry.id === message.id);
    const question = [...list.slice(0, Math.max(0, index))]
      .reverse()
      .find((entry) => entry.role === "user");
    if (!question) return;

    const assistantId = `msg-${Date.now()}-retry`;
    clearFailed(message.id);
    setMessagesByChat((prev) => ({
      ...prev,
      [activeChatId]: (prev[activeChatId] ?? []).filter(
        (entry) => entry.id !== message.id,
      ),
    }));
    appendAssistant(activeChatId, assistantId);
    queueMicrotask(() => {
      void streamAnswer(activeChatId, assistantId, question.content, {
        docs: attachedDocs,
        title: activeChat?.title || "New chat",
      });
    });
  };

  const handleStop = () => {
    abortRef.current?.abort();
    const stoppedId = streamingMessageId;
    finishStream();
    if (stoppedId) {
      setMessagesByChat((prev) => ({
        ...prev,
        [activeChatId]: (prev[activeChatId] ?? []).filter(
          (message) => message.id !== stoppedId || message.content.length > 0,
        ),
      }));
    }
  };

  // Web search --------------------------------------------------------
  const streamWebCard = async (input: {
    chatId: string;
    parentMessageId: string;
    insertAfterId?: string;
    searchingId: string;
    startStream: (opts: MessageSendOptions) => Promise<void>;
  }) => {
    const assistantId = `msg-${Date.now()}-web`;
    const webMessage: Message = {
      id: assistantId,
      chatId: input.chatId,
      role: "assistant",
      kind: "web_answer",
      parentMessageId: input.parentMessageId,
      content: "",
      sources: [],
      webSources: [],
      tokensIn: 0,
      tokensOut: 0,
      usedFreeBudget: true,
      createdAt: new Date().toISOString(),
    };

    setMessagesByChat((prev) => {
      const list = prev[input.chatId] ?? [];
      const index = input.insertAfterId
        ? list.findIndex((entry) => entry.id === input.insertAfterId)
        : -1;
      const next = [...list];
      next.splice(index >= 0 ? index + 1 : next.length, 0, webMessage);
      return { ...prev, [input.chatId]: next };
    });

    setWebSearchingId(input.searchingId);
    setStreamingMessageId(assistantId);
    const controller = new AbortController();
    abortRef.current = controller;

    const failWebCard = (text: string, code: string | undefined, byokNeeded: boolean) => {
      const tavilyKeyNeeded = code === "WEB_SEARCH_KEY_REQUIRED";
      setMessagesByChat((prev) => ({
        ...prev,
        [input.chatId]: (prev[input.chatId] ?? [])
          .map((entry) => {
            if (entry.id !== assistantId || entry.content) return entry;
            if (input.insertAfterId) return null;
            return {
              ...entry,
              kind: undefined,
              content: tavilyKeyNeeded
                ? "You’ve used your 10 free web searches. Add your Tavily API key in the Web panel to keep searching."
                : byokNeeded
                  ? `Add your own ${providerLabel} API key to search the web.`
                  : text,
            };
          })
          .filter((entry): entry is Message => entry !== null),
      }));
      if (!input.insertAfterId) {
        if (byokNeeded && !tavilyKeyNeeded) {
          markKeyRequired(assistantId);
        } else {
          markFailed(assistantId);
        }
      }
      if (tavilyKeyNeeded) {
        toast.error(text);
        setSidebarView("web");
        setSidebarCollapsed(false);
        window.dispatchEvent(new Event("contexta:web-usage-changed"));
      } else if (byokNeeded) {
        if (code === "SERVER_BUSY_TRY_BYOK") setServerBusy(true);
        setOutOfQuestionsOpen(true);
      } else {
        toast.error(text);
      }
      finishStream();
    };

    await input.startStream({
      signal: controller.signal,
      onEvent: (event) => {
        if (event.type === "delta") {
          patchMessage(input.chatId, assistantId, (entry) => ({
            ...entry,
            content: entry.content + event.delta,
          }));
        } else if (event.type === "web_sources") {
          patchMessage(input.chatId, assistantId, (entry) => ({
            ...entry,
            webSources: event.items,
          }));
        } else if (event.type === "usage") {
          patchMessage(input.chatId, assistantId, (entry) => ({
            ...entry,
            tokensIn: event.tokensIn,
            tokensOut: event.tokensOut,
          }));
          refreshUsage();
        } else if (event.type === "done") {
          if (event.messageId) {
            patchMessage(input.chatId, assistantId, (entry) => ({
              ...entry,
              id: event.messageId as string,
            }));
          }
          if (event.freeQuestionsRemaining === 0) setOutOfQuestionsOpen(true);
          refreshUsage();
          window.dispatchEvent(new Event("contexta:web-usage-changed"));
          finishStream();
        } else if (event.type === "error") {
          failWebCard(
            messageForCode(event.code, event.message),
            event.code,
            isByokRequired(event.code),
          );
        }
      },
      onDone: finishStream,
      onError: (error: unknown) => {
        if (controller.signal.aborted) return;
        const appError = error as { code?: string; status?: number } | null;
        failWebCard(
          messageForError(error, "Web search failed. You were not charged."),
          appError?.code,
          isByokRequired(appError?.code) || appError?.status === 402,
        );
      },
    });
  };

  const handleWebSearch = async (message: Message) => {
    if (!isPersistedUuid(message.id) || webSearchingId || streamingMessageId) return;
    await streamWebCard({
      chatId: activeChatId,
      parentMessageId: message.id,
      insertAfterId: message.id,
      searchingId: message.id,
      startStream: (opts) => messagesApi.webSearch(message.id, opts),
    });
  };

  const handleDirectWebSearch = async (content: string, query: string) => {
    if (webSearchingId || streamingMessageId) return;
    const chatId = await ensurePersistedChat();
    const userMsgId = `msg-${Date.now()}-user`;
    const userMessage: Message = {
      id: userMsgId,
      chatId,
      role: "user",
      content,
      sources: [],
      webSources: [],
      tokensIn: Math.ceil(content.length / 4),
      tokensOut: 0,
      usedFreeBudget: false,
      createdAt: new Date().toISOString(),
    };
    setMessagesByChat((prev) => ({
      ...prev,
      [chatId]: [...(prev[chatId] ?? []), userMessage],
    }));

    if (!isPersistedUuid(chatId)) {
      toast.error("Sign in with an active workspace to search the web.");
      return;
    }

    await streamWebCard({
      chatId,
      parentMessageId: userMsgId,
      searchingId: userMsgId,
      startStream: (opts) =>
        messagesApi.chatWebSearch(chatId, { content, query }, opts),
    });
  };

  // Scroll behaviour --------------------------------------------------
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const bottomRef = React.useRef<HTMLDivElement>(null);
  const stickToBottomRef = React.useRef(true);
  const [showScrollButton, setShowScrollButton] = React.useState(false);

  const scrollToBottom = React.useCallback((smooth: boolean) => {
    const el = scrollRef.current;
    if (!el) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth && !reduceMotion ? "smooth" : "auto" });
    stickToBottomRef.current = true;
    setShowScrollButton(false);
  }, []);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    stickToBottomRef.current = nearBottom;
    setShowScrollButton(!nearBottom);
  };

  React.useEffect(() => {
    if (stickToBottomRef.current) scrollToBottom(false);
  }, [messages, historyLoading, scrollToBottom, activeChatId]);

  const [documentsPanelOpen, setDocumentsPanelOpen] = React.useState(false);

  React.useEffect(() => {
    const toggle = () => setDocumentsPanelOpen((value) => !value);
    window.addEventListener("contexta:toggle-documents", toggle);
    return () => window.removeEventListener("contexta:toggle-documents", toggle);
  }, []);

  React.useEffect(() => {
    if (!documentsPanelOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDocumentsPanelOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [documentsPanelOpen]);

  // Composer/uploader entry points ------------------------------------
  const onFilesSelected = (files: File[]) => {
    void requestUploads(files);
  };

  const openUploadPicker = () => uploadInputRef.current?.click();

  const webParents = React.useMemo(() => {
    const set = new Set<string>();
    for (const message of messages) {
      if (message.kind === "web_answer" && message.parentMessageId) {
        set.add(message.parentMessageId);
      }
    }
    return set;
  }, [messages]);

  const { preferences } = usePreferences();
  const title = activeChat?.title || "New chat";
  const empty = messages.length === 0 && !historyLoading;

  React.useEffect(() => {
    if (typeof document === "undefined") return;
    document.title = preferences.displayChatTitleInTab
      ? `${title} — Contexta`
      : "Contexta";
  }, [preferences.displayChatTitleInTab, title]);

  return (
    <div className="relative flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg)]">
      <TopBar
        title={title}
        canRename={Boolean(activeChat)}
        onRename={(next) => {
          if (activeChat) renameChat(activeChat.id, next);
        }}
        documentsCount={attachedDocs.length}
        documentsOpen={documentsPanelOpen}
        onToggleDocuments={() => setDocumentsPanelOpen((value) => !value)}
        modelLabel={activeModelLabel}
        providerId={selectedProviderId}
        savedKeys={savedKeys}
        modelSuggestions={modelSuggestions}
        onSelectModel={handleSelectModel}
        onKeysChanged={refreshUsage}
        isPinned={Boolean(activeChat?.pinned)}
        onTogglePin={activeChat ? () => togglePinChat(activeChat.id) : undefined}
        chatId={activeChat && isPersistedUuid(activeChat.id) ? activeChat.id : null}
        bookmarkIds={activeChat?.bookmarkIds ?? []}
      />

      <ServerBusyBanner active={serverBusy && !hasOwnKey} onAddKey={() => setApiKeyOpen(true)} />

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        >
          <div className="mx-auto flex min-h-full w-full max-w-message flex-col px-4 py-6 sm:px-0">
            {historyLoading && messages.length === 0 ? (
              <div className="space-y-7 py-2" role="status">
                <span className="sr-only">Loading conversation</span>
                <MessageSkeleton />
                <MessageSkeleton />
                <MessageSkeleton />
              </div>
            ) : empty ? (
              <div className="flex flex-1 flex-col items-center justify-center py-6">
                {keyBlocked ? (
                  <div className="w-full max-w-[440px]">
                    <div className="mb-1.5 flex items-center gap-2 text-[13px] font-semibold text-[var(--text)]">
                      <span
                        aria-hidden="true"
                        className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[var(--accent-soft)] text-[var(--accent-text)]"
                      >
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                      </span>
                      <span>Contexta</span>
                    </div>
                    <KeyRequiredCard
                      promptText={`Add your own ${providerLabel} API key to send messages.`}
                      onAddKey={() => setApiKeyOpen(true)}
                    />
                  </div>
                ) : (
                  <div className="w-full -mt-10">
                    <div className="mb-7 flex items-center justify-center gap-3">
                      <div className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[#60a5fa]">
                        <Sparkles className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <h1 className="text-center text-[24px] font-semibold tracking-tight text-[var(--text)] sm:text-[28px]">
                        What&apos;s the first move?
                      </h1>
                    </div>

                    <Composer
                      onSend={(content) => void handleSendMessage(content)}
                      onStop={handleStop}
                      onFilesSelected={onFilesSelected}
                      onRetryFile={handleRetryPending}
                      onRemoveFile={handleRemovePending}
                      files={pendingFiles}
                      streaming={Boolean(streamingMessageId)}
                      disabled={keyBlocked}
                      blockedReason={blockedReason}
                      hasReadyDocument={hasReadyDocument}
                      canAttach={attachedDocs.length < documentsLimit && !keyBlocked}
                      placeholder={
                        hasReadyDocument
                          ? `Message ${providerLabel}`
                          : `Message ${providerLabel} or attach a PDF, DOCX, or TXT`
                      }
                      modelLabel={activeModelLabel}
                      onOpenModelSettings={() => setApiKeyOpen(true)}
                      webSearchEnabled={webSearchEnabled}
                      onToggleWebSearch={() => setWebSearchEnabled((v) => !v)}
                    />
                  </div>
                )}
              </div>
            ) : (
              <div
                ref={messagesListRef}
                className="space-y-7"
                style={{ fontSize: "var(--chat-font-size, 15px)" }}
              >
                {messages.map((message) => (
                  <ChatMessage
                    key={message.id}
                    message={message}
                    streaming={streamingMessageId === message.id}
                    webSearching={webSearchingId === message.id}
                    webAnswered={
                      message.kind === "web_answer"
                        ? false
                        : webParents.has(message.id)
                    }
                    failed={failedIds.has(message.id)}
                    keyRequired={keyRequiredIds.has(message.id)}
                    onAddKey={() => setApiKeyOpen(true)}
                    onSearchWeb={
                      isPersistedUuid(message.id)
                        ? (target) => void handleWebSearch(target)
                        : undefined
                    }
                    onRetry={handleRetry}
                    onJumpToSource={handleJumpToSource}
                  />
                ))}
              </div>
            )}
            <div ref={bottomRef} aria-hidden="true" />
          </div>
        </div>

        <SelectionAskPopover
          containerRef={messagesListRef}
          scrollRef={scrollRef}
          disabled={keyBlocked}
        />

        {preferences.showScrollToEnd && showScrollButton && (
          <button
            type="button"
            onClick={() => scrollToBottom(true)}
            aria-label="Scroll to bottom"
            className={cn(
              "ring-focus absolute bottom-4 left-1/2 z-20 inline-flex h-9 w-9 -translate-x-1/2 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shadow-menu transition-colors duration-150 hover:bg-[var(--surface-2)]",
            )}
          >
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
          </button>
        )}

        <div className="shrink-0 pb-[max(10px,env(safe-area-inset-bottom))]">
          {(!empty || keyBlocked) && (
            <>
              <Composer
                onSend={(content) => void handleSendMessage(content)}
                onStop={handleStop}
                onFilesSelected={onFilesSelected}
                onRetryFile={handleRetryPending}
                onRemoveFile={handleRemovePending}
                files={pendingFiles}
                streaming={Boolean(streamingMessageId)}
                disabled={keyBlocked}
                blockedReason={blockedReason}
                hasReadyDocument={hasReadyDocument}
                canAttach={attachedDocs.length < documentsLimit && !keyBlocked}
                modelLabel={activeModelLabel}
                onOpenModelSettings={() => setApiKeyOpen(true)}
                webSearchEnabled={webSearchEnabled}
                onToggleWebSearch={() => setWebSearchEnabled((v) => !v)}
              />
              <div className="mx-auto mt-2 w-full max-w-message px-4 sm:px-0">
                <QuotaChip
                  hasOwnKey={hasOwnKey}
                  remaining={remaining}
                  onAddKey={() => setOutOfQuestionsOpen(true)}
                />
              </div>
            </>
          )}

          <p className="mt-2 px-4 text-center text-[11px] text-[var(--text-muted)]">
            Contexta · Full-context document AI ·{" "}
            <Link href="/privacy" className="underline underline-offset-2 hover:text-[var(--text)]">
              Privacy policy
            </Link>{" "}
            ·{" "}
            <Link href="/terms" className="underline underline-offset-2 hover:text-[var(--text)]">
              Terms of service
            </Link>
          </p>
        </div>
      </div>

      <DocumentsPanel
        open={documentsPanelOpen}
        documents={attachedDocs}
        limit={documentsLimit}
        hasOwnKey={hasOwnKey}
        loading={documentsLoading}
        onClose={() => setDocumentsPanelOpen(false)}
        onAdd={openUploadPicker}
        onRemove={detachDocument}
        onViewText={openDocumentText}
        onAddKey={() => {
          setDocumentsPanelOpen(false);
          setOutOfQuestionsOpen(true);
        }}
      />

      <DocumentTextDrawer
        document={textDocument}
        text={textValue}
        loading={false}
        highlightText={textHighlight}
        onClose={() => {
          setTextDocument(null);
          setTextHighlight(undefined);
        }}
      />

      <PrivacyDialog
        open={privacyOpen}
        onOpenChange={setPrivacyOpen}
        onAccepted={handlePrivacyAccepted}
      />

      <DropOverlay onFiles={onFilesSelected} enabled={!keyBlocked} />

      <input
        ref={uploadInputRef}
        tabIndex={-1}
        type="file"
        accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
        multiple
        className="sr-only"
        aria-label="Add documents to this chat"
        onChange={(event) => {
          const selected = Array.from(event.target.files ?? []);
          if (selected.length > 0) void requestUploads(selected);
          event.target.value = "";
        }}
      />
    </div>
  );
}
