"use client";

import * as React from "react";
import Link from "next/link";
import { type Message, type Source } from "@contexta/shared";
import { MessageList } from "@/components/message-list";
import { ChatInput } from "@/components/chat-input";
import { SourcePanel } from "@/components/source-panel";
import { BriefPanel, type BriefData } from "@/components/brief-panel";
import { ThemeToggle } from "@/components/theme-toggle";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { demoApi, type DemoHistoryMessage } from "@/lib/api";

const WELCOME_TEXT =
  "Welcome to the **Contexta Live Demo**. I've prepared a brief for the sample employee handbook—ask any policy question below to see grounded answers with clickable citations.";

const DEMO_BRIEF: BriefData = {
  title: "Sample Employee Handbook",
  summary:
    "Company policy guide detailing annual PTO accrual, vacation carryover limits, and business expense reimbursement procedures.",
  keyPoints: [
    "Eligible full-time employees may carry over up to 5 unused vacation days into the next year.",
    "Carryover requests must be submitted at least two weeks prior to December 31.",
    "Business expenses require itemized receipts above $25 and submission within 30 days.",
  ],
  keyEntities: ["5-Day Cap", "December 15", "HR Portal", "30-Day Window"],
  fileName: "Sample employee handbook.pdf",
  sizeBytes: 412_000,
  pageCount: 12,
};

const DEMO_SOURCES: Source[] = [
  {
    n: 1,
    documentId: "demo-doc-1",
    fileName: "Sample employee handbook.pdf",
    page: 4,
    snippet:
      "Section 4.2: Eligible employees may carry over up to 5 unused vacation days into the next calendar year. Any unused vacation days above this limit are forfeited without payout.",
  },
  {
    n: 2,
    documentId: "demo-doc-1",
    fileName: "Sample employee handbook.pdf",
    page: 5,
    snippet:
      "Section 4.3: Carryover requests must be submitted through the HR portal at least two weeks before the calendar year-end (December 15 deadline).",
  },
  {
    n: 3,
    documentId: "demo-doc-1",
    fileName: "Sample employee handbook.pdf",
    page: 8,
    snippet:
      "Section 6.1: Travel and business expenses must be submitted within 30 days accompanied by itemized receipts for reimbursement.",
  },
];

const SAMPLE_PROMPTS = [
  "What are the rules for vacation carryover?",
  "What is the policy on expense reimbursements?",
];

function getDemoReply(text: string): { content: string; sources: Source[] } {
  const lower = text.toLowerCase();
  if (lower.includes("vacation") || lower.includes("carryover") || lower.includes("pto") || lower.includes("leave")) {
    return {
      content:
        "### Vacation Carryover Policy\n\nEligible employees may carry over a maximum of **5 unused vacation days** into the following calendar year [1].\n\n- Unused days beyond the 5-day cap are forfeited without payout [1].\n- Requests must be submitted via the HR portal at least **two weeks before year-end** (December 15) [2].",
      sources: [DEMO_SOURCES[0], DEMO_SOURCES[1]],
    };
  }
  if (lower.includes("expense") || lower.includes("travel") || lower.includes("reimburse")) {
    return {
      content:
        "### Expense Reimbursement Rules\n\nAll business-related expenses must comply with Section 6:\n- Claims must be submitted within **30 days** [3].\n- Itemized receipts are required for transactions above $25 [3].",
      sources: [DEMO_SOURCES[2]],
    };
  }
  return {
    content:
      "Based on the **Sample Employee Handbook**, full-time team members receive standard benefits, health coverage, and paid time off [1].\n\nClick **[1]** to inspect the exact passage in the source panel.",
    sources: [DEMO_SOURCES[0]],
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
    tokensIn: 0,
    tokensOut: 0,
    usedFreeBudget: false,
    createdAt: new Date().toISOString(),
  };
}

function toMessage(item: DemoHistoryMessage): Message {
  return {
    id: item.id,
    chatId: "demo",
    role: item.role,
    kind: item.role === "user" ? "question" : "doc_answer",
    content: item.content,
    sources: item.sources ?? [],
    tokensIn: 0,
    tokensOut: 0,
    usedFreeBudget: false,
    createdAt: item.createdAt,
  };
}

export default function DemoPage() {
  const [messages, setMessages] = React.useState<Message[]>([welcomeMessage()]);
  const [streamingMessageId, setStreamingMessageId] = React.useState<string | null>(null);
  const [sourcesOpen, setSourcesOpen] = React.useState(false);
  const [selectedSource, setSelectedSource] = React.useState<Source | null>(null);
  const [mobileTab, setMobileTab] = React.useState<"brief" | "chat">("chat");
  const [serverMode, setServerMode] = React.useState<boolean | null>(null);
  const [questionsRemaining, setQuestionsRemaining] = React.useState<number | null>(null);
  const [questionsCap, setQuestionsCap] = React.useState<number | null>(null);
  const [limitReached, setLimitReached] = React.useState(false);
  const abortRef = React.useRef(false);
  const abortControllerRef = React.useRef<AbortController | null>(null);
  const scrollContainerRef = React.useRef<HTMLDivElement>(null);

  // Phase 8: use the real demo endpoint (Redis/memory history + per-IP cap)
  // when the API is reachable; otherwise the page keeps working as a
  // self-contained sample.
  React.useEffect(() => {
    let cancelled = false;
    demoApi
      .start()
      .then((session) => {
        if (cancelled) return;
        setServerMode(true);
        setQuestionsRemaining(session.demoQuestionsRemaining);
        setQuestionsCap(session.demoQuestionsCap);
        setLimitReached(session.demoQuestionsRemaining <= 0);
        if (session.messages.length > 0) {
          setMessages((prev) =>
            prev.length > 1
              ? prev
              : [welcomeMessage(), ...session.messages.map(toMessage)],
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

  const handleToggleSource = (source: Source) => {
    setSelectedSource(source);
    setSourcesOpen(true);
  };

  const handleStop = () => {
    abortRef.current = true;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setStreamingMessageId(null);
  };

  const simulateLocalReply = async (assistantId: string, content: string) => {
    const reply = getDemoReply(content);
    let acc = "";
    for (const w of reply.content.split(/(\s+)/)) {
      if (abortRef.current) break;
      await new Promise((r) => setTimeout(r, 18));
      acc += w;
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantId ? { ...m, content: acc } : m)),
      );
    }
    if (abortRef.current) return;
    setMessages((prev) =>
      prev.map((m) => (m.id === assistantId ? { ...m, sources: reply.sources } : m)),
    );
    setStreamingMessageId(null);
  };

  const handleSend = async (content: string) => {
    if (streamingMessageId) return;
    if (serverMode && limitReached) {
      toast.error("Demo limit reached. Sign up to chat with your own files.");
      return;
    }
    abortRef.current = false;
    const userMsg: Message = {
      id: `msg-${Date.now()}-user`,
      chatId: "demo",
      role: "user",
      kind: "question",
      content,
      sources: [],
      tokensIn: 0,
      tokensOut: 0,
      usedFreeBudget: false,
      createdAt: new Date().toISOString(),
    };

    const assistantId = `msg-${Date.now()}-assistant`;
    const initialAssistant: Message = {
      id: assistantId,
      chatId: "demo",
      role: "assistant",
      kind: "doc_answer",
      content: "",
      sources: [],
      tokensIn: 240,
      tokensOut: 110,
      usedFreeBudget: false,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg, initialAssistant]);
    setStreamingMessageId(assistantId);

    if (!serverMode) {
      await simulateLocalReply(assistantId, content);
      return;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const patch = (updater: (m: Message) => Message) =>
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantId ? updater(m) : m)),
      );
    const finish = () => {
      setStreamingMessageId(null);
      abortControllerRef.current = null;
    };
    const removeEmpty = () =>
      setMessages((prev) =>
        prev.filter((m) => !(m.id === assistantId && !m.content)),
      );

    await demoApi.send(content, {
      signal: controller.signal,
      onEvent: (event) => {
        if (event.type === "delta") {
          patch((m) => ({ ...m, content: m.content + event.delta }));
        } else if (event.type === "sources") {
          patch((m) => ({ ...m, sources: event.sources }));
        } else if (event.type === "status") {
          patch((m) => ({ ...m, statusTag: event.tag }));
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
      onError: (err: unknown) => {
        if (controller.signal.aborted) return;
        const appErr = err as { code?: string; status?: number; message?: string };
        if (appErr?.code === "DEMO_LIMIT_REACHED") {
          setQuestionsRemaining(0);
          setLimitReached(true);
          removeEmpty();
          toast.error("Demo limit reached. Sign up to chat with your own files.");
          finish();
          return;
        }
        // Keep the demo usable if the API sleeps or is unreachable.
        if (!appErr?.status || appErr.status >= 500) {
          void simulateLocalReply(assistantId, content);
          return;
        }
        removeEmpty();
        toast.error(appErr?.message || "The demo could not answer. Try again.");
        finish();
      },
    });
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg)] text-[var(--text-primary)]">
      {/* Top Glass Bar */}
      <header className="glass z-20 flex items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3 sm:px-6 shrink-0">
        <div className="flex items-center gap-3">
          <Link href="/" className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-[var(--accent)] text-white font-semibold text-[13px]">
              C
            </div>
            <span className="font-semibold tracking-tight text-[15px]">Contexta</span>
          </Link>
          <Badge variant="accent">Live Demo</Badge>
          {questionsRemaining !== null && (
            <Badge variant={limitReached ? "danger" : "outline"} className="hidden sm:inline-flex">
              {limitReached
                ? "Demo limit reached"
                : `${questionsRemaining} of ${questionsCap ?? 5} free`}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link href="/signup">
            <Button size="sm">
              <span>{limitReached ? "Sign up to continue" : "Sign up"}</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
            </Button>
          </Link>
        </div>
      </header>

      {/* Mobile Tab Switcher */}
      <div className="lg:hidden border-b border-[var(--border)] bg-[var(--bg-secondary)]/40 px-4 py-2 shrink-0">
        <SegmentedControl
          ariaLabel="Demo view"
          size="sm"
          value={mobileTab}
          onChange={setMobileTab}
          options={[
            { value: "brief", label: "Brief" },
            { value: "chat", label: "Chat" },
          ]}
        />
      </div>

      {/* Split Workspace */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <aside
          className={`border-r border-[var(--border)] bg-[var(--bg-secondary)]/30 p-5 overflow-y-auto shrink-0 ${
            mobileTab === "brief" ? "flex-1 lg:flex-none" : "hidden lg:block"
          } lg:w-[390px] xl:w-[420px]`}
        >
          <BriefPanel brief={DEMO_BRIEF} />
        </aside>

        <div
          className={`flex-1 flex flex-col min-w-0 overflow-hidden ${
            mobileTab === "brief" ? "hidden lg:flex" : "flex"
          }`}
        >
          <div ref={scrollContainerRef} className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
            <div className="mx-auto max-w-[720px]">
              <MessageList
                messages={messages}
                streamingMessageId={streamingMessageId}
                onToggleSource={handleToggleSource}
                scrollContainerRef={scrollContainerRef}
              />
            </div>
          </div>

          <ChatInput
            onSend={handleSend}
            onStop={handleStop}
            streaming={streamingMessageId !== null}
            disabled={serverMode === true && limitReached}
            suggestions={messages.length <= 1 ? SAMPLE_PROMPTS : []}
            placeholder={
              limitReached
                ? "Demo limit reached — sign up to keep going"
                : "Ask about vacation carryover or expenses..."
            }
          />
        </div>

        <SourcePanel
          open={sourcesOpen}
          source={selectedSource}
          onClose={() => setSourcesOpen(false)}
        />
      </div>
    </div>
  );
}
