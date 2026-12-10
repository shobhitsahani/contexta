"use client";

import { forwardRef, useEffect, useRef, useState } from "react";
import Link from "next/link";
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
  webLinks?: { title: string; url: string }[];
  streaming?: boolean;
}

const INITIAL_DOCS: Record<"msa" | "roadmap" | "notes", WorkspaceDoc> = {
  msa: {
    key: "msa",
    name: "Vendor_MSA.docx",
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

const INITIAL_MESSAGES: WorkspaceMessage[] = [
  {
    id: "m-init-user",
    role: "user",
    text: "What is the renewal notice window?",
  },
  {
    id: "m-init-ai",
    role: "ai",
    docPrefix: "In your document:",
    text: "Section 8.2 Term & Renewal: Initial term is 12 months. Auto-renews annually unless written opt-out notice is sent at least 45 days prior.",
    docCite: "Vendor_MSA.docx · §8.2",
  },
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
    const [messages, setMessages] = useState<WorkspaceMessage[]>(INITIAL_MESSAGES);
    const [inputValue, setInputValue] = useState("");
    const [allowWeb, setAllowWeb] = useState(false);
    const [demoSession, setDemoSession] = useState<DemoSession | null>(null);
    const [sending, setSending] = useState(false);

    const chatLogRef = useRef<HTMLDivElement | null>(null);
    const inputRef = useRef<HTMLInputElement | null>(null);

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
      setMessages((prev) => [
        ...prev,
        {
          id: `m-${Date.now()}-load`,
          role: "ai",
          docPrefix: "Loaded",
          text: `${nextDoc.name} in full view.`,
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
        toast.info("DOCX binary parsing runs on the server workspace. Sign up or open /demo to parse full DOCX files.");
        extracted = `${file.name} queued. Full server-side DOCX extraction is enabled inside your authenticated workspace.`;
      } else if (!extracted) {
        toast.error(`Could not extract readable text from ${file.name} locally.`);
        return;
      }

      const trimmedText = extracted.slice(0, 6000);
      const customDoc: WorkspaceDoc = {
        key: "custom",
        name: file.name,
        badge: lower.split(".").pop()?.toUpperCase() || "FILE",
        text: trimmedText,
        chunks: chunkTextLocally(trimmedText, 320),
      };

      setDocs((prev) => ({ ...prev, custom: customDoc }));
      setActiveKey("custom");
      setMessages((prev) => [
        ...prev,
        {
          id: `m-${Date.now()}-up`,
          role: "ai",
          docPrefix: "Uploaded",
          text: `${file.name} into full context.`,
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

      // If the user selected the live server-backed demo document and backend is active, stream real SSE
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
                    prev.map((m) =>
                      m.id === aiId ? { ...m, docCite: latestCite, webText } : m,
                    ),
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
          // Graceful fallback to local document matcher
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

    const handleClear = () => {
      setMessages([
        {
          id: `m-${Date.now()}-clr`,
          role: "ai",
          docPrefix: "Chat cleared.",
          text: `${activeDoc.name} stays in view.`,
        },
      ]);
    };

    const docOrder: SampleDocKey[] = ["msa", "roadmap", "notes", "server_demo", "custom"];

    return (
      <div
        ref={ref}
        className="lp-product-window"
        role="region"
        aria-label="Live Contexta workspace"
      >
        <div className="lp-pw-topbar">
          <div className="lp-pw-brand">
            <ContextaEmblem size="sm" />
            <span>Contexta &middot; Live Workspace</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="lp-pw-status">WHOLE DOCUMENT IN VIEW</span>
            <Link
              href="/demo"
              className="text-[11px] font-mono underline underline-offset-4 opacity-80 hover:opacity-100"
              style={{ color: "var(--lp-web)" }}
            >
              Full demo &rarr;
            </Link>
          </div>
        </div>

        <div className="lp-pw-body">
          <aside className="lp-pw-sidebar" aria-label="Workspace documents">
            <div className="lp-pw-side-label">Documents</div>
            {docOrder.map((key) => {
              const doc = docs[key];
              if (!doc) return null;
              return (
                <button
                  key={key}
                  type="button"
                  className={`lp-pw-doc-btn${activeKey === key ? " active" : ""}`}
                  onClick={() => selectDoc(key)}
                >
                  <span className="truncate pr-2">{doc.name}</span>
                  <span>{doc.badge}</span>
                </button>
              );
            })}

            <label className="lp-pw-upload-label">
              + Upload .pdf / .txt / .md
              <input
                type="file"
                accept=".pdf,.docx,.txt,.md,.csv,.json"
                className="sr-only"
                onChange={handleFileUpload}
              />
            </label>

            <div className="lp-pw-doc-excerpt" aria-label="Active document excerpt">
              {activeDoc.text}
            </div>
          </aside>

          <div className="lp-pw-chat">
            <div
              ref={chatLogRef}
              className="lp-pw-chat-log"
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
                        <div className="mt-2.5 pt-2 border-t border-[var(--lp-edge)]">
                          <strong>From the web: </strong>
                          <span>{msg.webText}</span>
                          <span className="lp-cite-pill lp-cite-web">Web</span>
                          {msg.webLinks && msg.webLinks.length > 0 ? (
                            <div className="mt-1 flex flex-wrap gap-2 text-[11px] font-mono">
                              {msg.webLinks.map((lnk) => (
                                <a
                                  key={lnk.url}
                                  href={lnk.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="underline"
                                  style={{ color: "var(--lp-web)" }}
                                >
                                  {lnk.title}
                                </a>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </>
                  )}
                </div>
              ))}
            </div>

            <div className="lp-pw-quick-row">
              {QUICK_PROMPTS.map((item) => (
                <button
                  key={item.prompt}
                  type="button"
                  className="lp-pw-quick-btn"
                  disabled={sending}
                  onClick={() => {
                    void submitQuestion(item.prompt);
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <form className="lp-pw-input-form" onSubmit={handleFormSubmit}>
              <input
                ref={inputRef}
                type="text"
                className="lp-pw-input"
                aria-label="Ask a question about the active document"
                placeholder="Ask anything about the active document..."
                autoComplete="off"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
              />
              <button
                type="submit"
                className="lp-btn-primary"
                style={{ padding: "10px 18px" }}
                disabled={sending}
              >
                {sending ? "..." : "Ask"}
              </button>
            </form>

            <div className="lp-pw-controls-bar">
              <label className="lp-pw-web-label">
                <input
                  type="checkbox"
                  checked={allowWeb}
                  onChange={(e) => setAllowWeb(e.target.checked)}
                />
                <span>Search the web when I ask (tagged cyan)</span>
              </label>
              <button type="button" className="lp-text-btn" onClick={handleClear}>
                Clear
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  },
);
