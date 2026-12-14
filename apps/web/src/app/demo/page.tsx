"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, FileText, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { type Document as ContextaDoc, type Message, type MessageSource } from "@contexta/shared";
import { demoApi, type DemoSession } from "@/lib/api";
import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { DemoBanner } from "@/components/banners";
import { ChatMessage } from "@/components/chat/chat-message";
import { Composer } from "@/components/chat/composer";
import { UiProvider } from "@/components/ui-context";
import { AppProvider } from "@/context/app-context";
import { DocumentTextDrawer } from "@/components/documents/document-text-drawer";
import { type CitationSource } from "@/lib/citations";
import { isWebSearchRequest } from "@/lib/message-content";

const WELCOME_TEXT =
  "Welcome to the Contexta demo. I have a sample employee handbook attached. Ask about vacation carryover, expenses or benefits to see a grounded answer.";

const DEMO_SOURCES: MessageSource[] = [
  {
    n: 1,
    documentId: "00000000-0000-4000-8000-000000000001",
    fileName: "Sample employee handbook.pdf",
    page: 4,
    snippet:
      "Section 3.2: Employees may carry over up to five unused vacation days into the next calendar year.",
  },
  {
    n: 2,
    documentId: "00000000-0000-4000-8000-000000000001",
    fileName: "Sample employee handbook.pdf",
    page: 5,
    snippet:
      "Section 3.4: Carryover requests must be submitted in the HR portal by December 15.",
  },
  {
    n: 3,
    documentId: "00000000-0000-4000-8000-000000000001",
    fileName: "Sample employee handbook.pdf",
    page: 8,
    snippet:
      "Section 6.1: Expense claims must be submitted within 30 days with itemized receipts.",
  },
];

const SAMPLE_PROMPTS = [
  "What are the rules for vacation carryover?",
  "What is the policy on expense reimbursements?",
];

const DEMO_HANDBOOK_DOC: ContextaDoc = {
  id: "00000000-0000-4000-8000-000000000001",
  userId: null,
  name: "Sample employee handbook.pdf",
  mime: "application/pdf",
  sizeBytes: 24_800,
  status: "ready",
  pageCount: 8,
  isDemo: true,
  summaryStatus: "ready",
  createdAt: new Date(0).toISOString(),
};

const DEMO_HANDBOOK_TEXT = [
  "Section 3.2: Employees may carry over up to five unused vacation days into the next calendar year.",
  "Section 3.4: Carryover requests must be submitted in the HR portal by December 15.",
  "Section 6.1: Expense claims must be submitted within 30 days with itemized receipts.",
].join("\n\n");

function getDemoReply(text: string): { content: string; sources: MessageSource[] } {
  const lower = text.toLowerCase();
  if (
    lower.includes("vacation") ||
    lower.includes("carryover") ||
    lower.includes("pto") ||
    lower.includes("leave")
  ) {
    return {
      content:
        "Eligible employees may carry over a maximum of **5 unused vacation days** into the following calendar year [1].\n\n- Unused days beyond the 5-day cap are forfeited without payout [1].\n- Requests must be submitted through the HR portal by **December 15** [2].",
      sources: [DEMO_SOURCES[0]!, DEMO_SOURCES[1]!],
    };
  }
  if (
    lower.includes("expense") ||
    lower.includes("travel") ||
    lower.includes("reimburse")
  ) {
    return {
      content:
        "All business expenses must follow Section 6 of the handbook:\n\n- Claims must be submitted within **30 days** [1].\n- Itemized receipts are required for transactions above $25 [1].",
      sources: [{ ...DEMO_SOURCES[2]!, n: 1 }],
    };
  }
  return {
    content:
      "The sample handbook covers vacation, expenses and standard benefits for full-time team members [1]. Ask about one of those topics and I will answer from the document.",
    sources: [DEMO_SOURCES[0]!],
  };
}

function welcomeMessage(): Message {
  return {
    id: "demo-welcome",
    chatId: "demo",
    role: "assistant",
    kind: "doc_answer",
    content: WELCOME_TEXT,
    sources: [],
    webSources: [],
    tokensIn: 0,
    tokensOut: 0,
    usedFreeBudget: false,
    createdAt: new Date().toISOString(),
  };
}

function toMessage(item: DemoSession["messages"][number]): Message {
  return {
    id: item.id,
    chatId: "demo",
    role: item.role,
    kind: item.role === "user" ? "question" : "doc_answer",
    content: item.content,
    sources: item.sources ?? [],
    webSources: [],
    tokensIn: 0,
    tokensOut: 0,
    usedFreeBudget: false,
    createdAt: item.createdAt,
  };
}

export default function DemoPage() {
  const [messages, setMessages] = React.useState<Message[]>([welcomeMessage()]);
  const [streamingMessageId, setStreamingMessageId] = React.useState<string | null>(
    null,
  );
  const [serverMode, setServerMode] = React.useState<boolean | null>(null);
  const [questionsRemaining, setQuestionsRemaining] = React.useState<number | null>(
    null,
  );
  const [questionsCap, setQuestionsCap] = React.useState<number | null>(null);
  const [limitReached, setLimitReached] = React.useState(false);
  const [demoDoc, setDemoDoc] = React.useState<ContextaDoc>(DEMO_HANDBOOK_DOC);
  const [demoDocText, setDemoDocText] = React.useState<string>(DEMO_HANDBOOK_TEXT);
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [drawerHighlight, setDrawerHighlight] = React.useState<string | undefined>(undefined);
  const abortRef = React.useRef(false);
  const abortControllerRef = React.useRef<AbortController | null>(null);
  const bottomRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    let cancelled = false;
    demoApi
      .start()
      .then((session) => {
        if (cancelled) return;
        setServerMode(true);
        if (session.document) {
          setDemoDoc((prev) => ({
            ...prev,
            id: session.document!.id,
            name: session.document!.name,
            pageCount: session.document!.pageCount ?? prev.pageCount,
          }));
          if (session.document.text) {
            setDemoDocText(session.document.text);
          }
        }
        setQuestionsRemaining(session.demoQuestionsRemaining);
        setQuestionsCap(session.demoQuestionsCap);
        setLimitReached(session.demoQuestionsRemaining <= 0);
        if (session.messages.length > 0) {
          setMessages((prev) =>
            prev.length > 1 ? prev : [welcomeMessage(), ...session.messages.map(toMessage)],
          );
        }
      })
      .catch(() => {
        if (!cancelled) setServerMode(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  React.useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages, streamingMessageId]);

  const handleStop = () => {
    abortRef.current = true;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setStreamingMessageId(null);
  };

  const simulateLocalReply = async (assistantId: string, content: string) => {
    abortRef.current = false;
    const reply = getDemoReply(content);
    let acc = "";
    for (const word of reply.content.split(/(\s+)/)) {
      if (abortRef.current) break;
      await new Promise((resolve) => setTimeout(resolve, 14));
      acc += word;
      setMessages((prev) =>
        prev.map((message) =>
          message.id === assistantId ? { ...message, content: acc } : message,
        ),
      );
    }
    if (abortRef.current) return;
    setMessages((prev) =>
      prev.map((message) =>
        message.id === assistantId ? { ...message, sources: reply.sources } : message,
      ),
    );
    setStreamingMessageId(null);
  };

  const handleSend = async (content: string, options: { appendUser?: boolean } = {}) => {
    if (streamingMessageId) return;
    if (serverMode && limitReached) {
      toast.error("Demo limit reached. Sign up to chat with your own files.");
      return;
    }

    abortRef.current = false;
    const userMessage: Message = {
      id: `msg-${Date.now()}-user`,
      chatId: "demo",
      role: "user",
      kind: "question",
      content,
      sources: [],
      webSources: [],
      tokensIn: 0,
      tokensOut: 0,
      usedFreeBudget: false,
      createdAt: new Date().toISOString(),
    };
    const assistantId = `msg-${Date.now()}-assistant`;
    const assistant: Message = {
      id: assistantId,
      chatId: "demo",
      role: "assistant",
      kind: "doc_answer",
      content: "",
      sources: [],
      webSources: [],
      tokensIn: 0,
      tokensOut: 0,
      usedFreeBudget: false,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) =>
      options.appendUser === false ? [...prev, assistant] : [...prev, userMessage, assistant],
    );

    if (isWebSearchRequest(content)) {
      setMessages((prev) =>
        prev.map((message) =>
          message.id === assistantId
            ? {
                ...message,
                statusTag: "NOT_IN_DOC",
                kind: "not_in_doc",
                content:
                  "STATUS: NOT_IN_DOC\n\nWeb search isn’t enabled in the demo. Sign up to upload your own documents and search the web.",
              }
            : message,
        ),
      );
      return;
    }

    setStreamingMessageId(assistantId);

    if (!serverMode) {
      await simulateLocalReply(assistantId, content);
      return;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const patch = (updater: (message: Message) => Message) =>
      setMessages((prev) =>
        prev.map((message) => (message.id === assistantId ? updater(message) : message)),
      );
    const finish = () => {
      setStreamingMessageId(null);
      abortControllerRef.current = null;
    };
    const removeEmpty = () =>
      setMessages((prev) =>
        prev.filter((message) => !(message.id === assistantId && !message.content)),
      );

    await demoApi.send(content, {
      signal: controller.signal,
      onEvent: (event) => {
        if (event.type === "delta") {
          patch((message) => ({ ...message, content: message.content + event.delta }));
        } else if (event.type === "sources") {
          patch((message) => ({ ...message, sources: event.sources }));
        } else if (event.type === "status") {
          patch((message) => ({ ...message, statusTag: event.tag }));
        } else if (event.type === "done") {
          if (typeof event.freeQuestionsRemaining === "number") {
            setQuestionsRemaining(event.freeQuestionsRemaining);
            setLimitReached(event.freeQuestionsRemaining <= 0);
          }
          finish();
        } else if (event.type === "error") {
          removeEmpty();
          if (event.code === "DEMO_LIMIT_REACHED") {
            setQuestionsRemaining(0);
            setLimitReached(true);
          }
          toast.error(event.message);
          finish();
        }
      },
      onDone: finish,
      onError: (error: unknown) => {
        if (controller.signal.aborted) return;
        const appError = error as { code?: string; status?: number; message?: string } | null;
        if (appError?.code === "DEMO_LIMIT_REACHED") {
          setQuestionsRemaining(0);
          setLimitReached(true);
          removeEmpty();
          toast.error("Demo limit reached. Sign up to chat with your own files.");
          finish();
          return;
        }
        if (!appError?.status || appError.status >= 500) {
          void simulateLocalReply(assistantId, content);
          return;
        }
        removeEmpty();
        toast.error(appError?.message || "The demo could not answer. Try again.");
        finish();
      },
    });
  };

  const handleRetry = () => {
    if (streamingMessageId) return;
    const lastUser = lastQuestion(messages);
    if (!lastUser) return;
    setMessages((prev) => {
      const next = [...prev];
      while (next.length > 0 && next[next.length - 1]?.role === "assistant") next.pop();
      return next;
    });
    void handleSend(lastUser, { appendUser: false });
  };

  const showPrompts = messages.length <= 1 && !streamingMessageId;

  return (
    <AppProvider>
      <UiProvider>
      <div className="flex h-dvh flex-col overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-3">
          <Brand />
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--accent-text)]">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            Demo
          </span>
          <span className="hidden min-w-0 items-center gap-1.5 truncate text-[12px] text-[var(--text-muted)] sm:inline-flex">
            <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
            {demoDoc.name}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <ThemeToggle />
          <Link
            href="/signup"
            className="ring-focus inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] bg-[var(--accent-strong)] px-3 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-[#6d28d9]"
          >
            Sign up
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <DemoBanner />

      <main id="main-content" tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto focus:outline-none">
        <div className="mx-auto w-full max-w-message px-4 py-6 sm:px-0">
          <div className="space-y-7">
            {messages.map((message) => (
              <ChatMessage
                key={message.id}
                message={message}
                streaming={streamingMessageId === message.id}
                webSearching={false}
                webAnswered={false}
                onRetry={handleRetry}
                onJumpToSource={(source: CitationSource) => {
                  setDrawerHighlight(source.snippet);
                  setDrawerOpen(true);
                }}
              />
            ))}
            <div ref={bottomRef} aria-hidden="true" />
          </div>
        </div>
      </main>

      <div className="shrink-0 pb-[max(14px,env(safe-area-inset-bottom))]">
        {showPrompts && (
          <div className="mx-auto mb-2 flex w-full max-w-message flex-wrap gap-1.5 px-4 sm:px-0">
            {SAMPLE_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => void handleSend(prompt)}
                className="ring-focus rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[12.5px] text-[var(--text)] transition-colors duration-150 hover:border-[var(--accent)]/50 hover:bg-[var(--surface-2)]"
              >
                {prompt}
              </button>
            ))}
          </div>
        )}
        <Composer
          onSend={(content) => void handleSend(content)}
          onStop={handleStop}
          onFilesSelected={() => toast.info("Sign up to upload your own documents.")}
          onRetryFile={() => {}}
          onRemoveFile={() => {}}
          files={[]}
          streaming={Boolean(streamingMessageId)}
          disabled={serverMode === true && limitReached}
          blockedReason={
            serverMode === true && limitReached
              ? "Demo limit reached. Sign up to keep going."
              : null
          }
          hasReadyDocument
          canAttach={false}
          placeholder="Ask about vacation carryover or expenses"
        />
        <div className="mx-auto mt-2 w-full max-w-message px-4 sm:px-0">
          <p className="text-[11.5px] text-[var(--text-muted)]">
            {serverMode === false ? (
              "Self-contained demo. Answers are deterministic samples."
            ) : limitReached ? (
              <span>
                Demo limit reached.{" "}
                <Link href="/signup" className="font-medium text-[var(--accent-text)] hover:underline">
                  Sign up to keep going
                </Link>
              </span>
            ) : (
              `${questionsRemaining ?? "A few"} of ${
                questionsCap ?? 5
              } demo questions left today`
            )}
          </p>
        </div>
      </div>
      <DocumentTextDrawer
        document={drawerOpen ? demoDoc : null}
        text={demoDocText}
        loading={false}
        highlightText={drawerHighlight}
        onClose={() => setDrawerOpen(false)}
      />
      </div>
      </UiProvider>
    </AppProvider>
  );
}

function lastQuestion(messages: Message[]): string {
  return [...messages].reverse().find((message) => message.role === "user")?.content ?? "";
}
