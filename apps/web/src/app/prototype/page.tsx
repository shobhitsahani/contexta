"use client";

import * as React from "react";
import Link from "next/link";
import { type Message, type Source } from "@contexta/shared";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ThemeToggle } from "@/components/theme-toggle";
import { DropZone } from "@/components/drop-zone";
import { AnalyzingCard } from "@/components/analyzing-card";
import { BriefPanel, type BriefData } from "@/components/brief-panel";
import { MessageList } from "@/components/message-list";
import { ChatInput } from "@/components/chat-input";
import { SourcePanel } from "@/components/source-panel";
import {
  FileText,
  AlertCircle,
  ArrowRight,
  Plus,
  PanelLeft,
  Columns2,
  AlignCenter,
  Sparkles,
  RefreshCw,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type Direction = "A" | "B" | "C" | "D";
type SimState = "drop" | "analyzing" | "ready" | "error";

const SAMPLE_BRIEF: BriefData = {
  title: "Q4 Architecture & RAG Migration Brief",
  summary:
    "This specification outlines Contexta's migration to hybrid pgvector search with HNSW indexing, streaming SSE responses, and AES-256-GCM encrypted BYOK key storage.",
  keyPoints: [
    "Chunking splits documents into 600-token windows with 80-token overlap while preserving page numbers.",
    "Hybrid retrieval combines cosine similarity with PostgreSQL full-text rank fusion.",
    "Free-tier users receive 50,000 tokens before adding an OpenAI, Gemini, or Anthropic key.",
  ],
  keyEntities: ["pgvector", "HNSW", "Drizzle ORM", "AES-256-GCM", "Gemini Flash", "SSE"],
  sections: [
    {
      title: "1. Ingestion & Chunking",
      pageStart: 1,
      pageEnd: 3,
      summary: "PDF, DOCX, and TXT extraction with heading-aware paragraph merging.",
    },
    {
      title: "2. Vector Indexing & Retrieval",
      pageStart: 4,
      pageEnd: 7,
      summary: "768-dimension embeddings stored in PostgreSQL with cosine HNSW index.",
    },
  ],
  fileName: "Contexta_Architecture_v2.pdf",
  sizeBytes: 1_420_000,
  pageCount: 12,
};

const SAMPLE_SOURCES: Source[] = [
  {
    n: 1,
    documentId: "proto-doc-1",
    fileName: "Contexta_Architecture_v2.pdf",
    page: 4,
    snippet:
      "Section 2.1: Dense 768-dimension embeddings are indexed using pgvector HNSW cosine distance operators for sub-15ms top-k retrieval.",
  },
  {
    n: 2,
    documentId: "proto-doc-1",
    fileName: "Contexta_Architecture_v2.pdf",
    page: 8,
    snippet:
      "Section 4.2: Provider API keys are encrypted at rest with AES-256-GCM using a 12-byte random IV and never logged.",
  },
];

const INITIAL_MESSAGES: Message[] = [
  {
    id: "p-1",
    chatId: "proto",
    role: "user",
    content: "How does Contexta store embeddings and protect user API keys?",
    sources: [],
    tokensIn: 14,
    tokensOut: 0,
    usedFreeBudget: false,
    createdAt: new Date(Date.now() - 120000).toISOString(),
  },
  {
    id: "p-2",
    chatId: "proto",
    role: "assistant",
    content:
      "Embeddings are stored in PostgreSQL using **pgvector** with an **HNSW** cosine index at 768 dimensions [1].\n\nUser-supplied LLM keys are encrypted at rest with **AES-256-GCM** using a unique 12-byte IV per key and are never logged or sent back to the browser [2].",
    sources: SAMPLE_SOURCES,
    tokensIn: 180,
    tokensOut: 62,
    usedFreeBudget: true,
    createdAt: new Date(Date.now() - 60000).toISOString(),
  },
];

const SAMPLE_FILES = [
  { id: "f1", name: "Contexta_Architecture_v2.pdf", pages: 12, active: true },
  { id: "f2", name: "Employee_Handbook_2026.pdf", pages: 14, active: false },
  { id: "f3", name: "Security_Compliance_v2.docx", pages: 6, active: false },
];

export default function PrototypePage() {
  const [direction, setDirection] = React.useState<Direction>("B");
  const [simState, setSimState] = React.useState<SimState>("ready");
  const [activeFileId, setActiveFileId] = React.useState<string>("f1");
  const [messages, setMessages] = React.useState<Message[]>(INITIAL_MESSAGES);
  const [activeSource, setActiveSource] = React.useState<Source | null>(null);
  const [sourceOpen, setSourceOpen] = React.useState(false);
  const scrollRef = React.useRef<HTMLDivElement>(null);

  const handleFileSelect = (file: File) => {
    toast.success(`Loaded "${file.name}"`);
    setSimState("analyzing");
    setTimeout(() => setSimState("ready"), 1600);
  };

  const handleSend = (text: string) => {
    const userMsg: Message = {
      id: `pu-${Date.now()}`,
      chatId: "proto",
      role: "user",
      content: text,
      sources: [],
      tokensIn: 12,
      tokensOut: 0,
      usedFreeBudget: false,
      createdAt: new Date().toISOString(),
    };
    const replyMsg: Message = {
      id: `pa-${Date.now() + 1}`,
      chatId: "proto",
      role: "assistant",
      content: `Based on **${SAMPLE_BRIEF.fileName}**, ${text.toLowerCase().includes("chunk") ? "documents are split into ~600-token chunks with 80-token overlap [1]." : "all retrieved passages are verified against the active vector index [1][2]."}`,
      sources: SAMPLE_SOURCES,
      tokensIn: 120,
      tokensOut: 40,
      usedFreeBudget: true,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg, replyMsg]);
  };

  const handleOpenSource = (src: Source) => {
    setActiveSource(src);
    setSourceOpen(true);
  };

  const renderStateContent = (variant: "column" | "split-left" | "full") => {
    if (simState === "drop") {
      return (
        <div className={cn("mx-auto w-full", variant === "full" ? "max-w-[680px] py-10" : "py-2")}>
          <DropZone onFileSelect={handleFileSelect} compact={variant === "split-left"} />
        </div>
      );
    }

    if (simState === "analyzing") {
      return (
        <div className={cn("mx-auto w-full", variant === "full" ? "max-w-[680px] py-10" : "py-2")}>
          <AnalyzingCard
            fileName={SAMPLE_BRIEF.fileName}
            fileSizeBytes={SAMPLE_BRIEF.sizeBytes ?? undefined}
            step="analyzing"
            onCancel={() => setSimState("drop")}
          />
        </div>
      );
    }

    if (simState === "error") {
      return (
        <div
          role="alert"
          className="mx-auto w-full max-w-[640px] rounded-[24px] border border-[var(--danger)]/25 bg-[var(--surface)] p-6 text-center shadow-apple animate-fade-up"
        >
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[var(--danger)]/10 text-[var(--danger)]">
            <AlertCircle className="h-5 w-5" strokeWidth={1.5} />
          </div>
          <h3 className="text-[17px] font-semibold text-[var(--text-primary)]">
            Could not extract text from PDF
          </h3>
          <p className="mt-1.5 text-[14px] text-[var(--text-secondary)]">
            This file appears to be a scanned image without selectable text. Upload a text-based PDF, DOCX, or TXT file.
          </p>
          <div className="mt-5 flex justify-center gap-2.5">
            <Button onClick={() => setSimState("drop")}>
              <RefreshCw className="h-4 w-4" strokeWidth={1.5} />
              <span>Choose another file</span>
            </Button>
          </div>
        </div>
      );
    }

    return null;
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg)] text-[var(--text-primary)]">
      {/* Live Prototype Switcher Top Bar */}
      <header className="glass sticky top-0 z-30 border-b border-[var(--border)] px-4 py-3 sm:px-6 shrink-0">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link href="/" className="text-[15px] font-semibold tracking-tight">
              Contexta
            </Link>
            <Badge variant="accent">Phase 2 Prototype</Badge>
          </div>

          {/* 4 Layout Directions */}
          <div className="max-w-full overflow-x-auto">
            <SegmentedControl
              ariaLabel="Layout direction"
              size="sm"
              value={direction}
              onChange={setDirection}
              options={[
                { value: "A", label: "A · Column", icon: <AlignCenter className="h-3.5 w-3.5" strokeWidth={1.5} /> },
                { value: "B", label: "B · Split", icon: <Columns2 className="h-3.5 w-3.5" strokeWidth={1.5} /> },
                { value: "C", label: "C · Sidebar", icon: <PanelLeft className="h-3.5 w-3.5" strokeWidth={1.5} /> },
                { value: "D", label: "D · Immersive", icon: <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} /> },
              ]}
            />
          </div>

          {/* State Simulator + Theme + Promote */}
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              ariaLabel="Simulated state"
              size="sm"
              value={simState}
              onChange={setSimState}
              options={[
                { value: "drop", label: "Drop" },
                { value: "analyzing", label: "Analyzing" },
                { value: "ready", label: "Brief + Chat" },
                { value: "error", label: "Error" },
              ]}
            />
            <ThemeToggle />
            <Link href="/dashboard">
              <Button size="sm">
                <span>Open Production</span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Prototype Canvas */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Direction C: Left Library Sidebar */}
        {direction === "C" && (
          <aside className="hidden md:flex w-64 flex-col border-r border-[var(--border)] bg-[var(--bg-secondary)]/50 p-4 shrink-0">
            <Button
              size="sm"
              className="w-full justify-start"
              onClick={() => setSimState("drop")}
            >
              <Plus className="h-4 w-4" strokeWidth={1.5} />
              <span>New Document</span>
            </Button>
            <p className="mt-5 mb-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
              Files
            </p>
            <div className="space-y-1">
              {SAMPLE_FILES.map((f) => {
                const isActive = f.id === activeFileId;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setActiveFileId(f.id);
                      setSimState("ready");
                    }}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[13px] transition-colors",
                      isActive
                        ? "bg-[var(--surface)] font-medium text-[var(--text-primary)] shadow-apple border border-[var(--border)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]",
                    )}
                  >
                    <FileText className="h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={1.5} />
                    <span className="truncate">{f.name}</span>
                  </button>
                );
              })}
            </div>
          </aside>
        )}

        {/* Direction B: Split Brief Panel on Left */}
        {direction === "B" && (
          <aside className="hidden lg:flex w-[400px] xl:w-[440px] flex-col border-r border-[var(--border)] bg-[var(--bg-secondary)]/35 p-5 overflow-y-auto shrink-0">
            {simState === "ready" ? (
              <BriefPanel
                brief={SAMPLE_BRIEF}
                onReplaceFile={() => setSimState("drop")}
                onRemoveFile={() => setSimState("drop")}
              />
            ) : (
              renderStateContent("split-left")
            )}
          </aside>
        )}

        {/* Center / Right Main Column */}
        <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
          <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
            <div className="mx-auto max-w-[720px] space-y-6">
              {/* Direction A: Centered Single Column Brief above Chat */}
              {direction === "A" &&
                (simState === "ready" ? (
                  <BriefPanel
                    brief={SAMPLE_BRIEF}
                    onReplaceFile={() => setSimState("drop")}
                    onRemoveFile={() => setSimState("drop")}
                  />
                ) : (
                  renderStateContent("column")
                ))}

              {/* Direction B on mobile (when left pane is hidden) */}
              {direction === "B" && (
                <div className="lg:hidden">
                  {simState === "ready" ? (
                    <BriefPanel
                      brief={SAMPLE_BRIEF}
                      collapsible
                      defaultCollapsed
                      onReplaceFile={() => setSimState("drop")}
                    />
                  ) : (
                    renderStateContent("column")
                  )}
                </div>
              )}

              {/* Direction C: Compact Brief above Chat */}
              {direction === "C" &&
                (simState === "ready" ? (
                  <BriefPanel
                    brief={SAMPLE_BRIEF}
                    collapsible
                    onReplaceFile={() => setSimState("drop")}
                  />
                ) : (
                  renderStateContent("column")
                ))}

              {/* Direction D: Minimal Immersive Chat with Collapsible Brief Pill/Card */}
              {direction === "D" &&
                (simState === "ready" ? (
                  <BriefPanel
                    brief={SAMPLE_BRIEF}
                    collapsible
                    defaultCollapsed
                    onReplaceFile={() => setSimState("drop")}
                  />
                ) : (
                  renderStateContent("full")
                ))}

              {/* Chat Messages (shown when ready, or in B desktop right pane) */}
              {(simState === "ready" || direction === "B") && (
                <div className={cn(direction === "B" && simState !== "ready" && "hidden lg:block")}>
                  <MessageList
                    messages={simState === "ready" ? messages : []}
                    streamingMessageId={null}
                    onToggleSource={handleOpenSource}
                    scrollContainerRef={scrollRef}
                  />
                </div>
              )}
            </div>
          </div>

          <ChatInput
            onSend={handleSend}
            disabled={simState !== "ready"}
            suggestions={
              simState === "ready"
                ? ["How does chunking work?", "Explain the key encryption"]
                : []
            }
            onAttachClick={() => setSimState("drop")}
          />
        </div>

        {/* Source Citation Panel */}
        <SourcePanel
          open={sourceOpen}
          source={activeSource}
          onClose={() => setSourceOpen(false)}
        />
      </div>
    </div>
  );
}
