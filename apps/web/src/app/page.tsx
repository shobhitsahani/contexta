"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  UploadCloud,
  Sparkles,
  MessageCircle,
  BookOpen,
  ShieldCheck,
  FileText,
  ArrowRight,
} from "lucide-react";

const FEATURES = [
  {
    icon: UploadCloud,
    title: "Drop & analyze",
    desc: "Drop any PDF, DOCX, or TXT file. Watch real-time progress from upload to semantic indexing.",
  },
  {
    icon: FileText,
    title: "Instant brief",
    desc: "Get a structured summary, key points, and extracted entities before you ask a single question.",
  },
  {
    icon: MessageCircle,
    title: "Grounded chat",
    desc: "Stream answers directly from your documents with stop-generation and smart auto-scroll.",
  },
  {
    icon: BookOpen,
    title: "Verifiable citations",
    desc: "Click any [n] citation pill to inspect the exact source file, page number, and passage.",
  },
  {
    icon: Sparkles,
    title: "Free allowance",
    desc: "Start immediately with a free token budget, then bring your own Gemini, OpenAI, or Anthropic key.",
  },
  {
    icon: ShieldCheck,
    title: "AES-256-GCM BYOK",
    desc: "Personal API keys are encrypted at rest, verified once, and never logged or exposed.",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text-primary)]">
      {/* Glass Top Navigation */}
      <header className="glass sticky top-0 z-30 border-b border-[var(--border)]">
        <div className="mx-auto flex max-w-[1080px] items-center justify-between px-6 py-3.5">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[var(--accent)] text-white font-semibold text-[14px]">
              C
            </div>
            <span className="font-semibold tracking-tight text-[17px]">Contexta</span>
          </Link>

          <nav aria-label="Landing navigation" className="hidden md:flex items-center gap-7 text-[14px] font-medium text-[var(--text-secondary)]">
            <a href="#features" className="hover:text-[var(--text-primary)] transition-colors">
              Features
            </a>
            <Link href="/demo" className="hover:text-[var(--text-primary)] transition-colors">
              Live Demo
            </Link>
            <Link href="/prototype" className="hover:text-[var(--text-primary)] transition-colors">
              Prototypes
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link href="/login">
              <Button variant="ghost" size="sm">
                Sign in
              </Button>
            </Link>
            <Link href="/dashboard">
              <Button size="sm">Open App</Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <main className="flex-1">
        <section className="mx-auto max-w-[1080px] px-6 py-20 sm:py-28 text-center">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-secondary)] px-3.5 py-1 text-[13px] font-medium text-[var(--text-secondary)]">
            <span>Drop a file</span>
            <span aria-hidden="true">&rarr;</span>
            <span>Read the brief</span>
            <span aria-hidden="true">&rarr;</span>
            <span>Chat with citations</span>
          </p>

          <h1 className="mx-auto mt-6 max-w-3xl text-[40px] sm:text-[48px] font-semibold leading-[1.08] tracking-[-0.02em] text-[var(--text-primary)]">
            AI that understands your documents.
          </h1>

          <p className="mx-auto mt-5 max-w-xl text-[17px] leading-[1.5] text-[var(--text-secondary)]">
            Turn PDFs, Word documents, and notes into structured briefs and grounded conversations with clickable page citations.
          </p>

          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link href="/dashboard" className="w-full sm:w-auto">
              <Button size="lg" className="w-full sm:w-auto">
                <span>Start with a document</span>
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
              </Button>
            </Link>
            <Link href="/demo" className="w-full sm:w-auto">
              <Button variant="secondary" size="lg" className="w-full sm:w-auto">
                Try live demo
              </Button>
            </Link>
          </div>
        </section>

        {/* Features Grid */}
        <section id="features" className="border-t border-[var(--border)] bg-[var(--bg-secondary)]/50 py-20 px-6">
          <div className="mx-auto max-w-[1080px]">
            <div className="max-w-xl mb-12">
              <h2 className="text-[28px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                Designed for clarity and speed
              </h2>
              <p className="mt-2 text-[15px] text-[var(--text-secondary)]">
                No clutter. Every screen focuses on your document, its brief, and the conversation.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {FEATURES.map((f) => {
                const Icon = f.icon;
                return (
                  <div
                    key={f.title}
                    className="rounded-[20px] border border-[var(--border)] bg-[var(--surface)] p-6 shadow-apple"
                  >
                    <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-[12px] bg-[var(--accent-tint)] text-[var(--accent)]">
                      <Icon className="h-5 w-5" strokeWidth={1.5} />
                    </div>
                    <h3 className="text-[17px] font-semibold text-[var(--text-primary)]">
                      {f.title}
                    </h3>
                    <p className="mt-1.5 text-[14px] leading-[1.5] text-[var(--text-secondary)]">
                      {f.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--border)] px-6 py-8">
        <div className="mx-auto flex max-w-[1080px] flex-col sm:flex-row items-center justify-between gap-4 text-[13px] text-[var(--text-secondary)]">
          <span>Contexta &mdash; Grounded Document Intelligence</span>
          <div className="flex items-center gap-5">
            <Link href="/demo" className="hover:text-[var(--text-primary)]">
              Demo
            </Link>
            <Link href="/privacy" className="hover:text-[var(--text-primary)]">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-[var(--text-primary)]">
              Terms
            </Link>
            <Link href="/login" className="hover:text-[var(--text-primary)]">
              Sign in
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
