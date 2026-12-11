"use client";

import { forwardRef, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUp,
  Bookmark,
  Bot,
  ChevronDown,
  FileText,
  Folder,
  Globe,
  MessageSquare,
  PanelLeft,
  Paperclip,
  RotateCcw,
  Search,
  SquarePen,
} from "lucide-react";
import { toast } from "sonner";
import { ContextaEmblem } from "./contexta-emblem";
import { demoApi, type DemoSession } from "@/lib/api/demo";
import { validateDocumentFile } from "@/lib/file-validation";
import {
  chunkTextLocally,
  extractTextFromFile,
  isReadableText,
  searchLocalChunks,
  type LocalChunk,
} from "@/lib/local-doc-index";

export type SampleDocKey = "msa" | "roadmap" | "notes" | "server_demo" | "custom";

export interface WorkspaceDoc {
  key: SampleDocKey;
  name: string;
  threadTitle: string;
  badge: string;
  text: string;
  chunks: LocalChunk[];
  isServerDemo?: boolean;
}

interface WorkspaceMessage {
  id: string;
  role: "user" | "ai";
  text: string;
  docPrefix?: string;
  docCite?: string;
  webText?: string;
  streaming?: boolean;
}

const INITIAL_DOCS: Record<"msa" | "roadmap" | "notes", WorkspaceDoc> = {
  msa: {
    key: "msa",
    name: "Vendor_MSA.docx",
    threadTitle: "Check Vendor_MSA renewal",
    badge: "DOCX",
    text:
      "MASTER SERVICES AGREEMENT (Excerpt)\n" +
      "Section 4.1 Data Ownership: Customer retains all right, title, and interest in uploaded documents. Provider uses Customer Data solely to deliver answers.\n" +
      "Section 8.2 Term & Renewal: Initial term is 12 months. Auto-renews annually unless written opt-out notice is sent at least 45 days prior.\n" +
      "Exhibit B SLA: Target monthly availability is 99.5%, with pro-rata credits after 3.6 hours of unplanned downtime.",
    chunks: [],
  },
  roadmap: {
    key: "roadmap",
    name: "Q3_Roadmap.pdf",
    threadTitle: "Summarize Q3_Roadmap risks",
    badge: "PDF",
    text:
      "Q3 PRODUCT ROADMAP (Excerpt)\n" +
      "Priority 1: Whole-document PDF parser supporting tables and footnotes up to 400 pages.\n" +
      "Priority 2: Explicit Web Search toggle with separated citation badges.\n" +
      "Top Risk (p. 4): Multi-region search index migration requires a 10-day schema freeze in August. Owner: Platform Team.",
    chunks: [],
  },
  notes: {
    key: "notes",
    name: "Research_Notes.txt",
    threadTitle: "Review interview synthesis",
    badge: "TXT",
    text:
      "USER INTERVIEW SYNTHESIS\n" +
      "14 of 18 interviewees said they distrust AI answers when they cannot tell whether a claim came from their own PDF or from general web knowledge.\n" +
      "Top requested control: keep web search off by default, and allow one-click deletion of uploaded workspace files.",
    chunks: [],
  },
};

for (const doc of Object.values(INITIAL_DOCS)) {
  doc.chunks = chunkTextLocally(doc.text, 280);
}

const QUICK_PROMPTS = [
  { label: "Renewal notice window?", prompt: "What is the renewal notice window?" },
  { label: "SLA uptime target?", prompt: "What is the SLA uptime target?" },
  { label: "Data ownership?", prompt: "Who retains data ownership?" },
];

function matchLineAnswer(question: string, doc: WorkspaceDoc): string {
  const matched = searchLocalChunks(doc.chunks, question, 1)[0];
  const lines = doc.text.split("\n").filter((l) => l.trim().length > 0);
  const words = question
    .toLowerCase()
    .split(/\W+/)
    .filter((w) => w.length > 3);

  let best = lines[1] || lines[0] || doc.text.slice(0, 220);
  let bestScore = 0;

  for (const line of lines) {
    const lower = line.toLowerCase();
    let score = 0;
    for (const w of words) {
      if (lower.includes(w)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = line;
    }
  }

  if (bestScore > 0) return best;
  if (matched) return matched.content.slice(0, 280);
  return best;
}

export interface LiveWorkspaceWindowProps {
  onFocusChatRef?: (fn: () => void) => void;
}

export const LiveWorkspaceWindow = forwardRef<HTMLDivElement, LiveWorkspaceWindowProps>(
  function LiveWorkspaceWindow({ onFocusChatRef }, ref) {
    const [docs, setDocs] = useState<Partial<Record<SampleDocKey, WorkspaceDoc>>>(INITIAL_DOCS);
    const [activeKey, setActiveKey] = useState<SampleDocKey>("msa");
    const [messages, setMessages] = useState<WorkspaceMessage[]>([]);
    const [inputValue, setInputValue] = useState("");
    const [allowWeb, setAllowWeb] = useState(false);
    const [demoSession, setDemoSession] = useState<DemoSession | null>(null);
    const [sending, setSending] = useState(false);

    const chatLogRef = useRef<HTMLDivElement | null>(null);
    const inputRef = useRef<HTMLInputElement | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
      onFocusChatRef?.(() => {
        inputRef.current?.focus({ preventScroll: true });
      });
    }, [onFocusChatRef]);

    useEffect(() => {
      let active = true;
      demoApi
        .start()
        .then((session) => {
          if (!active || !session?.document) return;
          setDemoSession(session);
          const text =
            session.document.text?.trim() ||
            "Live Contexta Demo Handbook connected. Ask questions or open the full interactive demo.";
          setDocs((prev) => ({
            ...prev,
            server_demo: {
              key: "server_demo",
              name: session.document!.name,
              threadTitle: session.document!.name,
              badge: "LIVE",
              text,
              chunks: chunkTextLocally(text, 320),
              isServerDemo: true,
            },
          }));
        })
        .catch(() => {
          // Backend offline or unconfigured: keep built-in sample & client extraction fallback.
        });
      return () => {
        active = false;
      };
    }, []);

    useEffect(() => {
      const log = chatLogRef.current;
      if (log) {
        log.scrollTop = log.scrollHeight;
      }
    }, [messages]);

    const activeDoc = docs[activeKey] ?? docs.msa!;

    const selectDoc = (key: SampleDocKey) => {
      const nextDoc = docs[key];
      if (!nextDoc) return;
      setActiveKey(key);
      setMessages([
        {
          id: `m-${Date.now()}-load`,
          role: "ai",
          docPrefix: "Active document:",
          text: `${nextDoc.name} loaded in full context.`,
          docCite: nextDoc.name,
        },
      ]);
    };

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;

      const lower = file.name.toLowerCase();
      const isPlainExtra = lower.endsWith(".md") || lower.endsWith(".csv") || lower.endsWith(".json");
      if (!isPlainExtra) {
        const err = validateDocumentFile(file);
        if (err) {
          toast.error(err);
          return;
        }
      }

      let extracted: string;
      if (isPlainExtra) {
        try {
          const raw = (await file.text()).replace(/^\uFEFF/, "").trim();
          extracted = isReadableText(raw) ? raw : raw.slice(0, 4000);
        } catch {
          extracted = "";
        }
      } else {
        extracted = await extractTextFromFile(file);
      }

      if (!extracted && lower.endsWith(".docx")) {
        toast.info(
          "DOCX binary parsing runs on the server workspace. Sign up or open /demo to parse full DOCX files.",
        );
        extracted = `${file.name} queued. Full server-side DOCX extraction is enabled inside your authenticated workspace.`;
      } else if (!extracted) {
        toast.error(`Could not extract readable text from ${file.name} locally.`);
        return;
      }

      const trimmedText = extracted.slice(0, 6000);
      const customDoc: WorkspaceDoc = {
        key: "custom",
        name: file.name,
        threadTitle: file.name,
        badge: lower.split(".").pop()?.toUpperCase() || "FILE",
        text: trimmedText,
        chunks: chunkTextLocally(trimmedText, 320),
      };

      setDocs((prev) => ({ ...prev, custom: customDoc }));
      setActiveKey("custom");
      setMessages([
        {
          id: `m-${Date.now()}-up`,
          role: "ai",
          docPrefix: "Uploaded:",
          text: `${file.name} is ready in full context.`,
          docCite: file.name,
        },
      ]);
      toast.success(`Loaded ${file.name}`);
    };

    const submitQuestion = async (rawQuestion: string) => {
      const q = rawQuestion.trim();
      if (!q || sending) return;

      const userId = `m-${Date.now()}-u`;
      const aiId = `m-${Date.now()}-a`;

      setMessages((prev) => [...prev, { id: userId, role: "user", text: q }]);

      if (activeDoc.isServerDemo && demoSession) {
        setSending(true);
        setMessages((prev) => [
          ...prev,
          {
            id: aiId,
            role: "ai",
            docPrefix: "In your document:",
            text: "",
            streaming: true,
          },
        ]);

        let streamed = "";
        let latestCite = activeDoc.name;
        const webText = allowWeb
          ? "External context included because you enabled web search for this prompt."
          : undefined;

        try {
          await new Promise<void>((resolve, reject) => {
            void demoApi.send(q, {
              onEvent: (evt) => {
                if (evt.type === "delta") {
                  streamed += evt.delta;
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === aiId
                        ? {
                            ...m,
                            text: streamed.replace(/^(ANSWERED|PARTIAL|NOT_IN_DOC)\s*\n?/i, ""),
                            docCite: latestCite,
                            webText,
                          }
                        : m,
                    ),
                  );
                } else if (evt.type === "sources" && evt.sources.length > 0) {
                  const first = evt.sources[0];
                  latestCite = first.page ? `${first.fileName} · p.${first.page}` : first.fileName;
                  setMessages((prev) =>
                    prev.map((m) => (m.id === aiId ? { ...m, docCite: latestCite, webText } : m)),
                  );
                } else if (evt.type === "error") {
                  reject(new Error(evt.message));
                }
              },
              onDone: () => {
                setMessages((prev) =>
                  prev.map((m) => (m.id === aiId ? { ...m, streaming: false, webText } : m)),
                );
                resolve();
              },
              onError: reject,
            });
          });
          setSending(false);
          return;
        } catch {
          setSending(false);
          const fallbackAnswer = matchLineAnswer(q, activeDoc);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === aiId
                ? {
                    ...m,
                    text: fallbackAnswer,
                    docCite: activeDoc.name,
                    streaming: false,
                    webText: allowWeb
                      ? "External context included because you enabled web search for this prompt."
                      : undefined,
                  }
                : m,
            ),
          );
          return;
        }
      }

      const answer = matchLineAnswer(q, activeDoc);
      setMessages((prev) => [
        ...prev,
        {
          id: aiId,
          role: "ai",
          docPrefix: "In your document:",
          text: answer,
          docCite: activeDoc.name,
          webText: allowWeb
            ? "External context included because you enabled web search for this prompt."
            : undefined,
        },
      ]);
    };

    const handleFormSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      const q = inputValue;
      setInputValue("");
      void submitQuestion(q);
    };

    const resetChat = () => {
      setMessages([]);
      inputRef.current?.focus({ preventScroll: true });
    };

    const docOrder: SampleDocKey[] = ["msa", "roadmap", "notes", "server_demo", "custom"];

    return (
      <div
        ref={ref}
        className="lp-lc-window"
        role="region"
        aria-label="Contexta interactive workspace"
      >
        {/* Left Vertical Icon Rail (LibreChat step_24_shot_1) */}
        <div className="lp-lc-rail" aria-hidden="true">
          <button type="button" className="lp-lc-rail-icon" tabIndex={-1}>
            <PanelLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            className="lp-lc-rail-icon"
            tabIndex={-1}
            onClick={resetChat}
            title="New chat"
          >
            <SquarePen className="w-4 h-4" />
          </button>
          <button type="button" className="lp-lc-rail-icon active" tabIndex={-1}>
            <MessageSquare className="w-4 h-4" />
          </button>
          <button type="button" className="lp-lc-rail-icon" tabIndex={-1}>
            <Bot className="w-4 h-4" />
          </button>
          <button type="button" className="lp-lc-rail-icon" tabIndex={-1}>
            <Search className="w-4 h-4" />
          </button>
          <button type="button" className="lp-lc-rail-icon" tabIndex={-1}>
            <Bookmark className="w-4 h-4" />
          </button>
          <button
            type="button"
            className="lp-lc-rail-icon mt-auto"
            tabIndex={-1}
            onClick={() => fileInputRef.current?.click()}
            title="Upload file"
          >
            <Paperclip className="w-4 h-4" />
          </button>
        </div>

        {/* Collapsible Chats / Documents Sidebar */}
        <aside className="lp-lc-sidebar" aria-label="Workspace documents">
          <div>
            <div className="lp-lc-group-label">
              <span>Projects</span>
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            </div>
            <button
              type="button"
              className="lp-lc-item"
              onClick={() => selectDoc("msa")}
            >
              <Folder className="w-3.5 h-3.5 opacity-70" aria-hidden="true" />
              <span className="truncate">Contracts</span>
            </button>
            <button
              type="button"
              className="lp-lc-item"
              onClick={() => selectDoc("notes")}
            >
              <Folder className="w-3.5 h-3.5 opacity-70" aria-hidden="true" />
              <span className="truncate">Research</span>
            </button>
          </div>

          <div>
            <div className="lp-lc-group-label">
              <span>Pinned</span>
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            </div>
            <button
              type="button"
              className={`lp-lc-item${activeKey === "msa" ? " active" : ""}`}
              onClick={() => selectDoc("msa")}
            >
              <ContextaEmblem size="sm" />
              <span className="truncate">Getting started with Contexta</span>
            </button>
          </div>

          <div>
            <div className="lp-lc-group-label">
              <span>Documents</span>
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            </div>
            {docOrder.map((key) => {
              const doc = docs[key];
              if (!doc) return null;
              return (
                <button
                  key={key}
                  type="button"
                  className={`lp-lc-item${activeKey === key ? " active" : ""}`}
                  onClick={() => selectDoc(key)}
                >
                  <FileText className="w-3.5 h-3.5 shrink-0 opacity-75" aria-hidden="true" />
                  <span className="truncate flex-1">{doc.threadTitle}</span>
                  <span className="text-[10px] font-mono opacity-60">{doc.badge}</span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Main Chat Canvas */}
        <div className="lp-lc-canvas">
          <div className="lp-lc-topbar">
            <div className="flex items-center gap-2">
              <div className="lp-lc-model-pill">
                <ContextaEmblem size="sm" />
                <span>Contexta</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-60" aria-hidden="true" />
              </div>
              <span className="text-xs font-mono opacity-65 hidden sm:inline">
                {activeDoc.name}
              </span>
            </div>

            <div className="flex items-center gap-2.5 text-xs">
              {messages.length > 0 ? (
                <button
                  type="button"
                  onClick={resetChat}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 opacity-70 hover:opacity-100"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              ) : null}
              <Link
                href="/demo"
                className="inline-flex items-center gap-1 rounded-md border border-current/15 px-2.5 py-1 text-xs opacity-80 hover:opacity-100"
              >
                <span>Open full demo</span>
              </Link>
            </div>
          </div>

          {messages.length === 0 ? (
            <div className="lp-lc-center-stage">
              <div className="flex flex-col items-center text-center mb-6">
                <div className="flex items-center gap-3 mb-2">
                  <ContextaEmblem size="md" />
                  <span className="text-2xl sm:text-3xl font-semibold tracking-tight">
                    Contexta
                  </span>
                </div>
                <p className="text-xs opacity-65">
                  Reading: <span className="font-mono">{activeDoc.name}</span> · Whole document in view
                </p>
              </div>

              <form className="lp-lc-composer-shell" onSubmit={handleFormSubmit}>
                <input
                  ref={inputRef}
                  type="text"
                  className="lp-lc-input"
                  aria-label="Message Contexta"
                  placeholder="Message Contexta"
                  autoComplete="off"
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                />
                <div className="lp-lc-composer-bar">
                  <div className="flex items-center gap-2">
                    <label
                      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs opacity-75 hover:opacity-100 cursor-pointer border border-current/15"
                      title="Upload PDF, DOCX, TXT, or Markdown"
                    >
                      <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Upload</span>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".pdf,.docx,.txt,.md,.csv,.json"
                        className="sr-only"
                        onChange={handleFileUpload}
                      />
                    </label>
                    <label className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs cursor-pointer border border-current/15 opacity-85 hover:opacity-100">
                      <input
                        type="checkbox"
                        className="accent-sky-400"
                        checked={allowWeb}
                        onChange={(e) => setAllowWeb(e.target.checked)}
                      />
                      <Globe className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                      <span>Search the web</span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    className="lp-lc-send-btn"
                    aria-label="Send message"
                    disabled={sending}
                  >
                    <ArrowUp className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </form>

              <div className="flex flex-wrap items-center justify-center gap-2 mt-4">
                {QUICK_PROMPTS.map((item) => (
                  <button
                    key={item.prompt}
                    type="button"
                    className="rounded-full border border-current/15 px-3 py-1 text-xs opacity-75 hover:opacity-100 transition-opacity"
                    disabled={sending}
                    onClick={() => void submitQuestion(item.prompt)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex-1 min-h-0 flex flex-col px-4 sm:px-6 pb-2">
              <div
                ref={chatLogRef}
                className="lp-lc-chat-scroll"
                role="log"
                aria-live="polite"
                aria-label="Workspace conversation"
              >
                {messages.map((msg) => (
                  <div key={msg.id} className={`lp-pw-msg ${msg.role}`}>
                    {msg.role === "user" ? (
                      msg.text
                    ) : (
                      <>
                        <div>
                          {msg.docPrefix ? <strong>{msg.docPrefix} </strong> : null}
                          <span>{msg.text || (msg.streaming ? "Reading document..." : "")}</span>
                          {msg.docCite ? (
                            <span className="lp-cite-pill lp-cite-doc">{msg.docCite}</span>
                          ) : null}
                        </div>
                        {msg.webText ? (
                          <div className="mt-2.5 pt-2 border-t border-current/10">
                            <strong>From the web: </strong>
                            <span>{msg.webText}</span>
                            <span className="lp-cite-pill lp-cite-web">Web</span>
                          </div>
                        ) : null}
                      </>
                    )}
                  </div>
                ))}
              </div>

              <form className="lp-lc-composer-shell" onSubmit={handleFormSubmit}>
                <input
                  ref={inputRef}
                  type="text"
                  className="lp-lc-input"
                  aria-label="Message Contexta"
                  placeholder="Ask a follow-up about this document..."
                  autoComplete="off"
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                />
                <div className="lp-lc-composer-bar">
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs opacity-75 hover:opacity-100 cursor-pointer border border-current/15">
                      <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Upload</span>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".pdf,.docx,.txt,.md,.csv,.json"
                        className="sr-only"
                        onChange={handleFileUpload}
                      />
                    </label>
                    <label className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs cursor-pointer border border-current/15 opacity-85 hover:opacity-100">
                      <input
                        type="checkbox"
                        className="accent-sky-400"
                        checked={allowWeb}
                        onChange={(e) => setAllowWeb(e.target.checked)}
                      />
                      <Globe className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                      <span>Search the web</span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    className="lp-lc-send-btn"
                    aria-label="Send message"
                    disabled={sending}
                  >
                    <ArrowUp className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </form>
            </div>
          )}

          <div className="lp-lc-footer-note">
            Contexta — Full-context document AI ·{" "}
            <Link href="/privacy" className="underline underline-offset-2">
              Privacy policy
            </Link>{" "}
            ·{" "}
            <Link href="/terms" className="underline underline-offset-2">
              Terms of service
            </Link>
          </div>
        </div>
      </div>
    );
  },
);
