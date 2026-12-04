"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { type Message, type Source, type Document as ContextaDoc } from "@contexta/shared";
import {
  documentsApi,
  messagesApi,
  type MessageSendOptions,
  usageApi,
  isWaking,
} from "@/lib/api";
import { useApp } from "@/context/app-context";
import { buildBriefFromDocument } from "@/lib/brief-helpers";
import { getMockReply } from "@/lib/mock-replies";
import { DropZone } from "@/components/drop-zone";
import { AnalyzingCard, type AnalyzingStep } from "@/components/analyzing-card";
import { BriefPanel, type BriefData } from "@/components/brief-panel";
import { MessageList } from "@/components/message-list";
import { ChatInput } from "@/components/chat-input";
import { SourcePanel } from "@/components/source-panel";
import { SettingsDialog } from "@/components/settings-dialog";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  FileText,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  AlertCircle,
  Clock,
  Check,
  UploadCloud,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export default function DashboardPage() {
  const params = useParams();
  const routeChatId = params?.chatId as string | undefined;

  const {
    chats,
    documents,
    currentChatId,
    setCurrentChatId,
    renameChat,
    updateChatDocuments,
    addDocument,
    updateDocumentStatus,
    simulateIngestion,
  } = useApp();

  React.useEffect(() => {
    if (routeChatId) {
      setCurrentChatId(routeChatId);
    }
  }, [routeChatId, setCurrentChatId]);

  const activeChatId = routeChatId || currentChatId || chats[0]?.id || "chat-1";
  const activeChat = chats.find((c) => c.id === activeChatId) || chats[0];

  const [attachedDocIds, setAttachedDocIds] = React.useState<string[]>(
    activeChat?.documentIds || [],
  );
  const [chatMessages, setChatMessages] = React.useState<Record<string, Message[]>>(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("contexta_messages_store");
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && typeof parsed === "object") return parsed;
        }
      } catch {
        // ignore storage errors
      }
    }
    return {};
  });

  React.useEffect(() => {
    try {
      if (Object.keys(chatMessages).length > 0) {
        localStorage.setItem("contexta_messages_store", JSON.stringify(chatMessages));
      }
    } catch {
      // ignore storage errors
    }
  }, [chatMessages]);

  const [streamingMessageId, setStreamingMessageId] = React.useState<string | null>(null);
  const abortControllerRef = React.useRef<AbortController | null>(null);
  const scrollContainerRef = React.useRef<HTMLDivElement>(null);

  const [sourcesOpen, setSourcesOpen] = React.useState(false);
  const [selectedSource, setSelectedSource] = React.useState<Source | null>(null);
  const [inputDisabled, setInputDisabled] = React.useState(false);
  const [streamError, setStreamError] = React.useState<string | null>(null);

  // Brief & Split Panel state
  const [briefCollapsed, setBriefCollapsed] = React.useState(false);
  const [mobileTab, setMobileTab] = React.useState<"brief" | "chat">("chat");
  const [briefData, setBriefData] = React.useState<BriefData | null>(null);
  const [briefLoading, setBriefLoading] = React.useState(false);

  // Upload / Analyzing state inside workspace
  const [showDropZone, setShowDropZone] = React.useState(false);
  const [analyzingDoc, setAnalyzingDoc] = React.useState<{
    id: string;
    name: string;
    sizeBytes: number;
    step: AnalyzingStep;
  } | null>(null);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const pollTimerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);

  // Dialogs
  const [docPickerOpen, setDocPickerOpen] = React.useState(false);
  const [settingsOpen, setSettingsOpen] = React.useState(false);

  // Title editing
  const [isEditingTitle, setIsEditingTitle] = React.useState(false);
  const [titleInput, setTitleInput] = React.useState(activeChat?.title || "New conversation");

  // Usage info
  const [usageInfo, setUsageInfo] = React.useState<{
    freeTokensRemaining: number;
    hasOwnKey: boolean;
    keyRequired: boolean;
  } | null>(null);

  const refreshUsage = React.useCallback(() => {
    usageApi
      .get()
      .then((res) => {
        setUsageInfo({
          freeTokensRemaining: res.freeTokensRemaining,
          hasOwnKey: res.hasOwnKey,
          keyRequired: res.keyRequired,
        });
      })
      .catch(() => {
        setUsageInfo({
          freeTokensRemaining: 37550,
          hasOwnKey: false,
          keyRequired: false,
        });
      });
  }, []);

  React.useEffect(() => {
    refreshUsage();
  }, [refreshUsage]);

  // Sync active chat docs
  React.useEffect(() => {
    if (!activeChat) return;
    setTitleInput(activeChat.title);
    setAttachedDocIds(activeChat.documentIds || []);
  }, [activeChatId, activeChat]);

  // Load initial summary message if seeded by "Discuss in chat"
  React.useEffect(() => {
    if (!activeChatId) return;
    if (chatMessages[activeChatId]?.length) return;
    try {
      const stored = localStorage.getItem(`contexta_chat_init_${activeChatId}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        setChatMessages((prev) => ({
          ...prev,
          [activeChatId]: [
            {
              id: `msg-init-${activeChatId}`,
              chatId: activeChatId,
              role: "assistant",
              content: parsed.content,
              sources: parsed.sources || [],
              tokensIn: 320,
              tokensOut: 220,
              usedFreeBudget: true,
              createdAt: new Date().toISOString(),
            },
          ],
        }));
      }
    } catch {
      // ignore
    }
  }, [activeChatId, chatMessages]);

  const attachedDocs = documents.filter((d) => attachedDocIds.includes(d.id));
  const primaryDoc = attachedDocs[0] || null;

  // Fetch or synthesize brief for primaryDoc
  React.useEffect(() => {
    if (!primaryDoc) {
      setBriefData(null);
      return;
    }
    let cancelled = false;
    setBriefLoading(true);
    documentsApi
      .summary(primaryDoc.id)
      .then((res) => {
        if (!cancelled) {
          const summary = res?.summary as import("@/lib/types").DocumentSummary | null | undefined;
          setBriefData(buildBriefFromDocument(primaryDoc, summary));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setBriefData(buildBriefFromDocument(primaryDoc));
        }
      })
      .finally(() => {
        if (!cancelled) setBriefLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [primaryDoc?.id, primaryDoc?.status]);

  // Cleanup polling on unmount
  React.useEffect(() => {
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, []);

  const handleFileUpload = async (file: File) => {
    setUploadError(null);
    setShowDropZone(false);
    setMobileTab("brief");
    const tempId = `doc-${Date.now()}`;
    const ext = file.name.split(".").pop()?.toLowerCase();

    const newDoc: ContextaDoc = {
      id: tempId,
      userId: null,
      name: file.name,
      mime: file.type || (ext === "pdf" ? "application/pdf" : "text/plain"),
      sizeBytes: file.size,
      status: "queued",
      pageCount: ext === "pdf" ? 8 : 1,
      isDemo: false,
      summaryStatus: "ready",
      createdAt: new Date().toISOString(),
    };

    addDocument(newDoc);
    setAnalyzingDoc({
      id: tempId,
      name: file.name,
      sizeBytes: file.size,
      step: "uploading",
    });

    try {
      const created = await documentsApi.upload(file);
      const realId = created.id || tempId;
      setAnalyzingDoc({
        id: realId,
        name: file.name,
        sizeBytes: file.size,
        step: "reading",
      });

      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      pollTimerRef.current = setInterval(async () => {
        try {
          const updated = await documentsApi.get(realId);
          updateDocumentStatus(realId, updated.status, updated.error);
          if (updated.status === "parsing") {
            setAnalyzingDoc((prev) => (prev ? { ...prev, step: "reading" } : null));
          } else if (updated.status === "embedding") {
            setAnalyzingDoc((prev) => (prev ? { ...prev, step: "analyzing" } : null));
          } else if (updated.status === "ready") {
            if (pollTimerRef.current) clearInterval(pollTimerRef.current);
            setAnalyzingDoc(null);
            setAttachedDocIds([realId]);
            updateChatDocuments(activeChatId, [realId]);
            toast.success(`"${file.name}" is ready`);
          } else if (updated.status === "failed") {
            if (pollTimerRef.current) clearInterval(pollTimerRef.current);
            setAnalyzingDoc(null);
            setUploadError(updated.error || "Failed to process document.");
            setShowDropZone(true);
          }
        } catch {
          if (pollTimerRef.current) clearInterval(pollTimerRef.current);
        }
      }, 2000);
    } catch {
      // Offline / demo simulation fallback
      setAnalyzingDoc({
        id: tempId,
        name: file.name,
        sizeBytes: file.size,
        step: "reading",
      });
      setTimeout(() => {
        setAnalyzingDoc((prev) => (prev ? { ...prev, step: "analyzing" } : null));
      }, 1800);
      await simulateIngestion(tempId);
      setAnalyzingDoc(null);
      setAttachedDocIds([tempId]);
      updateChatDocuments(activeChatId, [tempId]);
      toast.success(`"${file.name}" analyzed`);
    }
  };

  const handleCancelAnalysis = () => {
    if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    setAnalyzingDoc(null);
    setShowDropZone(true);
    toast.info("Analysis cancelled");
  };

  const handleSaveTitle = () => {
    setIsEditingTitle(false);
    if (titleInput.trim() && activeChat) {
      renameChat(activeChat.id, titleInput.trim());
    } else if (activeChat) {
      setTitleInput(activeChat.title);
    }
  };

  const handleStopStream = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setStreamingMessageId(null);
    setInputDisabled(false);
  };

  const simulateLocalStream = async (assistantId: string, content: string, sources: Source[]) => {
    const words = content.split(/(\s+)/);
    let acc = "";
    for (const w of words) {
      if (!abortControllerRef.current) break;
      await new Promise((r) => setTimeout(r, 18));
      acc += w;
      setChatMessages((prev) => ({
        ...prev,
        [activeChatId]: (prev[activeChatId] || []).map((m) =>
          m.id === assistantId ? { ...m, content: acc } : m,
        ),
      }));
    }
    if (!abortControllerRef.current) return;
    setChatMessages((prev) => ({
      ...prev,
      [activeChatId]: (prev[activeChatId] || []).map((m) =>
        m.id === assistantId ? { ...m, sources } : m,
      ),
    }));
    setStreamingMessageId(null);
    setInputDisabled(false);
    abortControllerRef.current = null;
  };

  const handleSendMessage = async (content: string) => {
    setStreamError(null);
    const userMsg: Message = {
      id: `msg-${Date.now()}-user`,
      chatId: activeChatId,
      role: "user",
      content,
      sources: [],
      tokensIn: Math.ceil(content.length / 4),
      tokensOut: 0,
      usedFreeBudget: false,
      createdAt: new Date().toISOString(),
    };

    const assistantId = `msg-${Date.now()}-assistant`;
    const assistantMsg: Message = {
      id: assistantId,
      chatId: activeChatId,
      role: "assistant",
      content: "",
      sources: [],
      tokensIn: 0,
      tokensOut: 0,
      usedFreeBudget: true,
      createdAt: new Date().toISOString(),
    };

    setChatMessages((prev) => ({
      ...prev,
      [activeChatId]: [...(prev[activeChatId] || []), userMsg, assistantMsg],
    }));

    setStreamingMessageId(assistantId);
    setInputDisabled(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const opts: MessageSendOptions = {
      signal: controller.signal,
      onEvent: (event) => {
        if (event.type === "delta") {
          setChatMessages((prev) => ({
            ...prev,
            [activeChatId]: (prev[activeChatId] || []).map((m) =>
              m.id === assistantId ? { ...m, content: m.content + event.delta } : m,
            ),
          }));
        } else if (event.type === "sources") {
          setChatMessages((prev) => ({
            ...prev,
            [activeChatId]: (prev[activeChatId] || []).map((m) =>
              m.id === assistantId ? { ...m, sources: event.sources } : m,
            ),
          }));
        } else if (event.type === "usage") {
          setChatMessages((prev) => ({
            ...prev,
            [activeChatId]: (prev[activeChatId] || []).map((m) =>
              m.id === assistantId
                ? { ...m, tokensIn: event.tokensIn, tokensOut: event.tokensOut }
                : m,
            ),
          }));
          refreshUsage();
        } else if (event.type === "error") {
          if (event.code === "KEY_REQUIRED") {
            setStreamError("Free query allowance reached. Add your own API key to continue.");
            setSettingsOpen(true);
          } else {
            setStreamError(event.message);
          }
          setStreamingMessageId(null);
          setInputDisabled(false);
          abortControllerRef.current = null;
        }
      },
      onDone: () => {
        setStreamingMessageId(null);
        setInputDisabled(false);
        abortControllerRef.current = null;
      },
      onError: (err: unknown) => {
        if (controller.signal.aborted) return;
        const appErr = err as { code?: string; status?: number; message?: string };
        if (appErr?.code === "KEY_REQUIRED" || appErr?.status === 402) {
          setStreamError("Free query allowance reached. Add your own API key to continue.");
          setSettingsOpen(true);
          setStreamingMessageId(null);
          setInputDisabled(false);
          abortControllerRef.current = null;
        } else if (
          !appErr?.status ||
          appErr.status >= 500 ||
          (appErr.message && appErr.message.includes("Unable to reach"))
        ) {
          const mock = getMockReply(content, attachedDocs, activeChat?.title);
          simulateLocalStream(assistantId, mock.content, mock.sources);
        } else {
          setStreamError(appErr.message || "Failed to generate response.");
          setStreamingMessageId(null);
          setInputDisabled(false);
          abortControllerRef.current = null;
        }
      },
    };

    try {
      await messagesApi.send(activeChatId, { content }, opts);
    } catch {
      if (!controller.signal.aborted) {
        const mock = getMockReply(content, attachedDocs, activeChat?.title);
        await simulateLocalStream(assistantId, mock.content, mock.sources);
      }
    }
  };

  const messages = chatMessages[activeChatId] || [];
  const remainingQueries = usageInfo
    ? Math.max(0, Math.round(usageInfo.freeTokensRemaining / 5000))
    : null;
  const keyBlocked = Boolean(usageInfo?.keyRequired && !usageInfo?.hasOwnKey);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[var(--bg)]">
      {/* Top Glass Header */}
      <header className="glass z-20 flex items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3 sm:px-6 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setBriefCollapsed((v) => !v)}
            aria-label={briefCollapsed ? "Show brief panel" : "Hide brief panel"}
            className="hidden lg:inline-flex"
          >
            {briefCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" strokeWidth={1.5} />
            ) : (
              <PanelLeftClose className="h-4 w-4" strokeWidth={1.5} />
            )}
          </Button>

          {isEditingTitle ? (
            <input
              autoFocus
              aria-label="Edit conversation title"
              className="rounded-[8px] border border-[var(--accent)] bg-[var(--surface)] px-2.5 py-1 text-[15px] font-semibold text-[var(--text-primary)] focus:outline-none"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              onBlur={handleSaveTitle}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSaveTitle();
                if (e.key === "Escape") {
                  setIsEditingTitle(false);
                  setTitleInput(activeChat?.title || "");
                }
              }}
            />
          ) : (
            <button
              type="button"
              onClick={() => setIsEditingTitle(true)}
              className="truncate text-left text-[15px] font-semibold tracking-tight text-[var(--text-primary)] hover:text-[var(--accent)] transition-colors"
              title="Click to rename"
            >
              {activeChat?.title || "New Conversation"}
            </button>
          )}
        </div>

        {/* Right Controls: Active File Pill + Usage + Settings */}
        <div className="flex items-center gap-2 shrink-0">
          {primaryDoc && (
            <button
              type="button"
              onClick={() => setDocPickerOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-1.5 text-[13px] font-medium text-[var(--text-primary)] hover:border-[var(--accent)]/40 transition-colors max-w-[210px]"
            >
              <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" strokeWidth={1.5} />
              <span className="truncate">{primaryDoc.name}</span>
            </button>
          )}

          {usageInfo && (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              {usageInfo.hasOwnKey ? (
                <Badge variant="success" className="border-0 px-0 py-0 bg-transparent">
                  BYOK Active
                </Badge>
              ) : (
                <span>{remainingQueries} free left</span>
              )}
            </button>
          )}

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setSettingsOpen(true)}
            aria-label="Open API key settings"
          >
            <Settings className="h-4 w-4" strokeWidth={1.5} />
          </Button>
        </div>
      </header>

      {/* Mobile Brief / Chat Switcher */}
      {primaryDoc && (
        <div className="lg:hidden flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg-secondary)]/40 px-4 py-2 shrink-0">
          <SegmentedControl
            ariaLabel="Workspace view"
            size="sm"
            value={mobileTab}
            onChange={setMobileTab}
            options={[
              { value: "brief", label: "Brief" },
              { value: "chat", label: "Chat" },
            ]}
          />
          <Button type="button" variant="ghost" size="sm" onClick={() => setDocPickerOpen(true)}>
            <UploadCloud className="h-4 w-4" strokeWidth={1.5} />
            <span>Files</span>
          </Button>
        </div>
      )}

      {/* Banners */}
      {isWaking() && (
        <div className="border-b border-[var(--border)] bg-[var(--accent-tint)] px-4 py-2 text-[13px] text-[var(--accent)] flex items-center gap-2 shrink-0">
          <Clock className="h-4 w-4 animate-spin" strokeWidth={1.5} />
          <span>Waking up the server…</span>
        </div>
      )}

      {keyBlocked && (
        <div className="border-b border-[var(--warning)]/30 bg-[var(--warning)]/10 px-4 py-2.5 text-[13px] text-[var(--text-primary)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-[var(--warning)] shrink-0" strokeWidth={1.5} />
            <span>Free query allowance reached. Add your own API key to continue.</span>
          </div>
          <Button type="button" size="sm" onClick={() => setSettingsOpen(true)}>
            Add API Key
          </Button>
        </div>
      )}

      {streamError && (
        <div
          role="alert"
          className="border-b border-[var(--danger)]/25 bg-[var(--danger)]/10 px-4 py-2.5 text-[13px] text-[var(--danger)] flex items-center justify-between gap-3 shrink-0"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>{streamError}</span>
          </div>
          <button
            type="button"
            onClick={() => setStreamError(null)}
            className="text-[12px] font-medium underline underline-offset-2"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Split Workspace: Left Brief Panel + Right Chat */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left Brief Panel (only shown when a primaryDoc exists; Desktop when open, or Mobile when tab === 'brief') */}
        {primaryDoc && (
          <aside
            aria-label="Document brief and upload"
            className={cn(
              "border-r border-[var(--border)] bg-[var(--bg-secondary)]/30 overflow-y-auto p-5 shrink-0",
              mobileTab === "brief" ? "flex-1 lg:flex-none" : "hidden",
              !briefCollapsed ? "lg:block lg:w-[390px] xl:w-[430px]" : "lg:hidden",
            )}
          >
            {analyzingDoc ? (
              <AnalyzingCard
                fileName={analyzingDoc.name}
                fileSizeBytes={analyzingDoc.sizeBytes}
                step={analyzingDoc.step}
                onCancel={handleCancelAnalysis}
              />
            ) : showDropZone ? (
              <div className="space-y-4">
                <DropZone
                  onFileSelect={handleFileUpload}
                  error={uploadError}
                  onClearError={() => setUploadError(null)}
                  compact
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-full"
                  onClick={() => setShowDropZone(false)}
                >
                  Back to current brief
                </Button>
              </div>
            ) : (
              briefData && (
                <BriefPanel
                  brief={briefData}
                  loading={briefLoading}
                  onReplaceFile={() => {
                    setShowDropZone(true);
                    setMobileTab("brief");
                  }}
                  onRemoveFile={() => {
                    setAttachedDocIds([]);
                    updateChatDocuments(activeChatId, []);
                    setShowDropZone(false);
                  }}
                />
              )
            )}
          </aside>
        )}

        {/* Main Chat Column */}
        <div
          className={cn(
            "flex-1 flex flex-col min-w-0 overflow-hidden",
            primaryDoc && mobileTab === "brief" ? "hidden lg:flex" : "flex",
          )}
        >
          <div ref={scrollContainerRef} className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
            <div className="mx-auto max-w-[720px] space-y-6">
              {/* Single Hero DropZone or AnalyzingCard when no document is active */}
              {!primaryDoc &&
                (analyzingDoc ? (
                  <AnalyzingCard
                    fileName={analyzingDoc.name}
                    fileSizeBytes={analyzingDoc.sizeBytes}
                    step={analyzingDoc.step}
                    onCancel={handleCancelAnalysis}
                  />
                ) : (
                  <DropZone
                    onFileSelect={handleFileUpload}
                    error={uploadError}
                    onClearError={() => setUploadError(null)}
                  />
                ))}

              {/* Mobile: show AnalyzingCard in Chat tab when replacing an existing document */}
              {primaryDoc && analyzingDoc && (
                <div className="lg:hidden">
                  <AnalyzingCard
                    fileName={analyzingDoc.name}
                    fileSizeBytes={analyzingDoc.sizeBytes}
                    step={analyzingDoc.step}
                    onCancel={handleCancelAnalysis}
                  />
                </div>
              )}

              {(primaryDoc || messages.length > 0) && (
                <MessageList
                  messages={messages}
                  streamingMessageId={streamingMessageId}
                  onToggleSource={(src) => {
                    setSelectedSource(src);
                    setSourcesOpen(true);
                  }}
                  scrollContainerRef={scrollContainerRef}
                />
              )}
            </div>
          </div>

          <ChatInput
            onSend={handleSendMessage}
            onStop={handleStopStream}
            streaming={streamingMessageId !== null}
            disabled={inputDisabled || keyBlocked}
            onAttachClick={() => setDocPickerOpen(true)}
            attachLabel="Switch or upload document"
            suggestions={
              messages.length === 0 && primaryDoc
                ? [
                    `Summarize ${primaryDoc.name}`,
                    "What are the key takeaways?",
                    "List the main entities and terms",
                  ]
                : []
            }
          />
        </div>

        {/* Source Citation Drawer */}
        <SourcePanel
          open={sourcesOpen}
          source={selectedSource}
          onClose={() => setSourcesOpen(false)}
        />
      </div>

      {/* Document Switcher & Upload Dialog */}
      <Dialog open={docPickerOpen} onOpenChange={setDocPickerOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Active Document</DialogTitle>
            <DialogDescription>
              Select an indexed document for this chat or upload a new file.
            </DialogDescription>
          </DialogHeader>

          <div className="mt-4 space-y-4">
            <DropZone
              compact
              onFileSelect={(file) => {
                setDocPickerOpen(false);
                handleFileUpload(file);
              }}
            />

            {documents.length > 0 && (
              <div className="space-y-1.5 max-h-56 overflow-y-auto">
                <p className="text-[12px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                  Your Library
                </p>
                {documents.map((doc) => {
                  const selected = attachedDocIds.includes(doc.id);
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => {
                        setAttachedDocIds([doc.id]);
                        updateChatDocuments(activeChatId, [doc.id]);
                        setShowDropZone(false);
                        setDocPickerOpen(false);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between rounded-[12px] border px-3.5 py-2.5 text-left text-[14px] transition-colors",
                        selected
                          ? "border-[var(--accent)] bg-[var(--accent-tint)] text-[var(--text-primary)] font-medium"
                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]",
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={1.5} />
                        <span className="truncate">{doc.name}</span>
                      </div>
                      {selected && <Check className="h-4 w-4 text-[var(--accent)] shrink-0" strokeWidth={2} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Settings & BYOK Dialog */}
      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        onUpdated={refreshUsage}
      />
    </div>
  );
}
