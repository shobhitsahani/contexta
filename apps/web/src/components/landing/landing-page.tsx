"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  Code2,
  Cpu,
  Database,
  FileSearch,
  Folder,
  Globe,
  KeyRound,
  Layers,
  Lock,
  Play,
  Plus,
  RotateCcw,
  ScanText,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import "@/app/landing.css";
import { accountApi } from "@/lib/api";
import { ThemeToggle } from "@/components/theme-toggle";
import { ContextaEmblem } from "./contexta-emblem";
import { LiveWorkspaceWindow } from "./live-workspace-window";
import { LandingAuthModal, type AuthModalMode } from "./landing-auth-modal";
import { ProviderMarquee } from "./provider-marquee";

const GITHUB_REPO_URL = "https://github.com/shobhitsahani/contexta";

function GitHubMark({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
    </svg>
  );
}

const TRUST_ITEMS = [
  "PDF Documents",
  "Scanned PDF Vision",
  "Tesseract OCR",
  "Word (.docx)",
  "Plain Text (.txt)",
  "Pinecone Vectors",
  "PostgreSQL Hybrid",
  "AES-256-GCM BYOK",
  "Opt-In Web Search",
];

interface BentoItem {
  title: string;
  desc: string;
  href: string;
  icon: typeof Folder;
}

const CAPABILITY_CARDS: BentoItem[] = [
  {
    title: "Multi-Doc Chats",
    desc: "Keep related contracts, specs, and notes organized inside focused project conversations.",
    href: "#workspace",
    icon: Folder,
  },
  {
    title: "Scanned PDF Vision",
    desc: "Automatically detect image-only scans and read them with vision models plus OCR fallback.",
    href: "#workspace",
    icon: ScanText,
  },
  {
    title: "Chat Summarization",
    desc: "Keep recent messages verbatim while summarizing older context so long threads stay sharp.",
    href: "#capabilities",
    icon: Layers,
  },
  {
    title: "Hybrid Search",
    desc: "Combine Pinecone semantic vectors with PostgreSQL full-text search via Reciprocal Rank Fusion.",
    href: "#capabilities",
    icon: FileSearch,
  },
  {
    title: "Encrypted BYOK",
    desc: "Store Gemini, OpenAI, Anthropic, or custom endpoint keys encrypted with AES-256-GCM.",
    href: "#providers",
    icon: KeyRound,
  },
  {
    title: "Pinecone + Postgres",
    desc: "Store lightweight vectors in Pinecone while keeping chunk text isolated inside PostgreSQL.",
    href: "#capabilities",
    icon: Database,
  },
  {
    title: "Web Search",
    desc: "Give your model live internet access only when you explicitly click Search the web.",
    href: "#sources",
    icon: Globe,
  },
  {
    title: "Citation Chips",
    desc: "Trace document clauses and external web links in visually separated answer cards.",
    href: "#sources",
    icon: BookOpen,
  },
  {
    title: "Authentication",
    desc: "Email and password with Argon2id hashing, Google OAuth sign-in, and instant account deletion.",
    href: "/privacy",
    icon: ShieldCheck,
  },
];

const BAR_HEIGHTS = [34, 48, 42, 62, 74, 88];
const BAR_LABELS = ["Pg 1", "Pg 2", "Pg 3", "Pg 4", "Pg 5", "Pg 6"];

export function LandingPage() {
  const router = useRouter();
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthModalMode>("signup");
  const [bannerOpen, setBannerOpen] = useState(true);
  const [artifactTab, setArtifactTab] = useState<"preview" | "code">("preview");
  const [webModeActive, setWebModeActive] = useState(false);
  const [instructionTab, setInstructionTab] = useState<"inline" | "prompt">("inline");

  const workspaceSectionRef = useRef<HTMLDivElement | null>(null);
  const focusChatFnRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let active = true;
    accountApi
      .me()
      .then((res) => {
        if (active && res?.user?.email) {
          setSignedInEmail(res.user.email);
        }
      })
      .catch(() => {
        // Logged out visitor
      });
    return () => {
      active = false;
    };
  }, []);

  const jumpToWorkspace = useCallback(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    workspaceSectionRef.current?.scrollIntoView({
      behavior: reduced ? "auto" : "smooth",
      block: "start",
    });
    window.setTimeout(() => {
      focusChatFnRef.current?.();
    }, reduced ? 0 : 450);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        jumpToWorkspace();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [jumpToWorkspace]);

  const openAuthModal = useCallback((mode: AuthModalMode) => {
    setAuthMode(mode);
    setAuthOpen(true);
  }, []);

  return (
    <div className="landing-root">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      {/* 1. Top Announcement Bar (LibreChat step_6_shot_1) */}
      {bannerOpen ? (
        <div className="lp-announce" role="region" aria-label="Announcement">
          <span>
            Contexta reads full PDF, DOCX, and TXT files with zero silent web searches.
          </span>
          <a
            href="#workspace"
            className="lp-announce-link"
            onClick={(e) => {
              e.preventDefault();
              jumpToWorkspace();
            }}
          >
            <span>Learn more</span>
            <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
          </a>
          <button
            type="button"
            className="lp-announce-close"
            aria-label="Dismiss announcement"
            onClick={() => setBannerOpen(false)}
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* 2. Sticky Navbar (LibreChat step_6_shot_1) */}
      <header className="lp-header">
        <div className="lp-container lp-header-inner">
          <div className="lp-header-left">
            <a href="#top" className="lp-brand-link" aria-label="Contexta Home">
              <ContextaEmblem size="md" />
              <span>Contexta</span>
            </a>

            <nav className="lp-nav-links" aria-label="Primary navigation">
              <a href="#capabilities" className="lp-nav-link">
                Features
              </a>
              <a href="#providers" className="lp-nav-link">
                Models
              </a>
              <a href="#sources" className="lp-nav-link">
                Sources
              </a>
              <a href="#privacy" className="lp-nav-link">
                Privacy
              </a>
            </nav>
          </div>

          <div className="lp-header-right">
            <button
              type="button"
              className="lp-search-pill"
              onClick={jumpToWorkspace}
              aria-label="Search workspace"
            >
              <span className="inline-flex items-center gap-2">
                <Search className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Search</span>
              </span>
              <span className="lp-kbd-group">
                <span className="lp-kbd">Ctrl</span>
                <span className="lp-kbd">K</span>
              </span>
            </button>

            <ThemeToggle className="w-9 h-9 rounded-full border border-[var(--lp-hairline)] bg-[var(--lp-elevated)] text-[var(--lp-ink-muted)] hover:text-[var(--lp-ink)] hover:border-[var(--lp-border-hover)]" />

            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noreferrer"
              aria-label="Contexta on GitHub"
              title="GitHub"
              className="lp-icon-pill"
            >
              <GitHubMark className="w-[18px] h-[18px]" />
            </a>

            <button
              type="button"
              className="lp-text-btn"
              onClick={() => openAuthModal("signin")}
            >
              Sign in
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1}>
        {/* 3. Hero + Peeking LibreChat Desktop Mockup (step_6_shot_1 + step_24_shot_1) */}
        <section id="top" className="lp-hero">
          <div className="lp-container">
            <div className="lp-hero-stack">
              <a href="#capabilities" className="lp-eyebrow-pill">
                <Sparkles className="w-3.5 h-3.5 text-[var(--lp-doc-bright)]" aria-hidden="true" />
                <span>Full-Context AI</span>
                <span className="lp-eyebrow-sep" aria-hidden="true" />
                <span className="lp-eyebrow-strong">Free Plan</span>
                <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
              </a>

              <h1 className="lp-h1">
                <span>The Open-Context</span>
                <span className="lp-h1-sub">AI Workspace</span>
              </h1>

              <p className="lp-hero-lead">
                Contexta brings together your uploaded documents and leading AI models in one
                unified, source-grounded interface
              </p>

              <div className="lp-cta-row">
                <button
                  type="button"
                  className="lp-pill-primary"
                  onClick={() => {
                    if (signedInEmail) {
                      router.push("/dashboard");
                    } else {
                      openAuthModal("signup");
                    }
                  }}
                >
                  <span>Get Started</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  className="lp-pill-secondary"
                  onClick={() => openAuthModal("signin")}
                >
                  <span>Login</span>
                  <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div id="workspace" ref={workspaceSectionRef} className="lp-showcase-wrap">
              <LiveWorkspaceWindow
                onFocusChatRef={(fn) => {
                  focusChatFnRef.current = fn;
                }}
              />
            </div>
          </div>
        </section>

        {/* 4. Format Trust Strip (step_6_shot_3) */}
        <section className="lp-trust-strip" aria-label="Supported formats">
          <div className="lp-container">
            <p className="lp-trust-label">BUILT FOR REAL DOCUMENTS EVERYWHERE</p>
          </div>
          <div className="lp-trust-marquee">
            <div className="lp-trust-track">
              {[...TRUST_ITEMS, ...TRUST_ITEMS].map((item, idx) => (
                <figure
                  key={`${item}-${idx}`}
                  className="lp-trust-figure"
                  aria-hidden={idx >= TRUST_ITEMS.length}
                >
                  <span>{item}</span>
                </figure>
              ))}
            </div>
          </div>
        </section>

        {/* 5. Capabilities Section ("Everything you need") */}
        <section id="capabilities" className="lp-section">
          <div className="lp-container">
            <div className="lp-intro-split">
              <h2 className="lp-h2">Everything you need</h2>
              <p className="lp-lead">
                From everyday questions to complex document review, all in one workspace.
              </p>
            </div>

            {/* Pillar 01: Whole-Doc Reader (LibreChat Agents Card Style — step_19_shot_1) */}
            <div className="lp-pillar-split">
              <div>
                <span className="lp-pillar-num">01</span>
                <h3 className="lp-h3">Readers</h3>
                <p className="lp-lead">
                  Read whole PDFs, DOCX files, and notes together with automatic scanned-page vision,
                  OCR fallback, and explicit web search gates.
                </p>
                <a href="#workspace" className="lp-inline-link">
                  <span>Learn more</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>

              <div className="lp-agent-card">
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-xl border border-[var(--lp-hairline)] bg-[var(--lp-ground)] grid place-items-center shrink-0">
                    <ContextaEmblem size="md" />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="lp-agent-row font-medium">Document Analyst</div>
                    <div className="lp-agent-row text-[var(--lp-ink-muted)]">
                      Clear answers. Grounded sources. Useful citations.
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--lp-ink-muted)] mb-1">
                      MODEL <span className="text-red-400">*</span>
                    </div>
                    <div className="lp-agent-row flex items-center gap-2 font-mono text-xs">
                      <Cpu className="w-3.5 h-3.5 opacity-75" aria-hidden="true" />
                      <span className="truncate">gemini-2.5-flash</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--lp-ink-muted)] mb-1">
                      SCOPE <span className="text-red-400">*</span>
                    </div>
                    <div className="lp-agent-row flex items-center justify-between font-mono text-xs">
                      <span>whole_doc</span>
                      <ChevronDown className="w-3.5 h-3.5 opacity-60" aria-hidden="true" />
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--lp-ink-muted)]">
                      INSTRUCTIONS
                    </span>
                    <div className="inline-flex rounded-md border border-[var(--lp-hairline)] bg-[var(--lp-ground)] p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setInstructionTab("inline")}
                        className={`px-2 py-0.5 rounded ${
                          instructionTab === "inline"
                            ? "bg-[var(--lp-elevated-2)] text-[var(--lp-ink)]"
                            : "text-[var(--lp-ink-muted)]"
                        }`}
                      >
                        Inline
                      </button>
                      <button
                        type="button"
                        onClick={() => setInstructionTab("prompt")}
                        className={`px-2 py-0.5 rounded ${
                          instructionTab === "prompt"
                            ? "bg-[var(--lp-elevated-2)] text-[var(--lp-ink)]"
                            : "text-[var(--lp-ink-muted)]"
                        }`}
                      >
                        Prompt
                      </button>
                    </div>
                  </div>
                  <div className="lp-agent-row text-xs leading-relaxed text-[var(--lp-ink-sec)]">
                    {instructionTab === "inline"
                      ? "Read every uploaded document in full. Start replies with ANSWERED, PARTIAL, or NOT_IN_DOC and never mix document facts with web results."
                      : "Prompt mode: Only trigger external search when the user clicks Search the web. Keep citations concise unless page numbers are requested."}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--lp-ink-muted)]">
                      TOOLS <span className="ml-1 opacity-75">2</span>
                    </span>
                    <span className="text-[11px] text-[var(--lp-ink-muted)] inline-flex items-center gap-1">
                      <Plus className="w-3 h-3" aria-hidden="true" />
                      Active
                    </span>
                  </div>
                  <div className="space-y-2">
                    <div className="lp-agent-row flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-md bg-[var(--lp-doc-dim)] text-[var(--lp-doc-bright)] grid place-items-center">
                        <FileSearch className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                      <span className="font-medium text-xs">Full-Context File Search</span>
                    </div>
                    <div className="lp-agent-row flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-md bg-[var(--lp-web-dim)] text-[var(--lp-web)] grid place-items-center">
                        <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                      <span className="font-medium text-xs">Web Search (Opt-In Only)</span>
                    </div>
                  </div>
                </div>

                <div className="pt-1 flex items-center justify-between text-xs text-[var(--lp-ink-muted)]">
                  <span>Vision + Tesseract OCR fallback ready</span>
                  <span className="font-mono text-[11px]">v1.0</span>
                </div>
              </div>
            </div>

            {/* Pillar 02: Models (Centered + Dual Marquee — step_6_shot_5) */}
            <div id="providers" className="lp-pillar-center">
              <div className="lp-pillar-center-copy">
                <span className="lp-pillar-num">02</span>
                <h3 className="lp-h3">Models</h3>
                <p className="lp-lead">
                  Bring leading AI providers and local models together in one workspace.
                </p>
                <Link
                  href={signedInEmail ? "/settings" : "/signup"}
                  className="lp-inline-link justify-center"
                >
                  <span>Learn more</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </div>

              <ProviderMarquee />
            </div>

            {/* Pillar 03: Verified Sources / Artifacts Preview (step_6_shot_7) */}
            <div id="sources" className="lp-pillar-split">
              <div>
                <span className="lp-pillar-num">03</span>
                <h3 className="lp-h3">Verified Sources</h3>
                <p className="lp-lead">
                  Turn uploaded documents into grounded answers, clear page citations, and
                  explicitly separated web cards when you ask for live context.
                </p>
                <a
                  href="#workspace"
                  className="lp-inline-link"
                  onClick={(e) => {
                    e.preventDefault();
                    jumpToWorkspace();
                  }}
                >
                  <span>Learn more</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>

              <div className="lp-artifact-frame">
                <div className="lp-artifact-topbar">
                  <div className="lp-artifact-tabs">
                    <button
                      type="button"
                      onClick={() => setArtifactTab("code")}
                      className={`lp-artifact-tab inline-flex items-center gap-1.5 ${
                        artifactTab === "code" ? "active" : ""
                      }`}
                    >
                      <Code2 className="w-3 h-3" aria-hidden="true" />
                      <span>JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setArtifactTab("preview")}
                      className={`lp-artifact-tab inline-flex items-center gap-1.5 ${
                        artifactTab === "preview" ? "active" : ""
                      }`}
                    >
                      <Play className="w-3 h-3" aria-hidden="true" />
                      <span>Preview</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-[var(--lp-ink-muted)]">
                    <button
                      type="button"
                      onClick={() => setWebModeActive((v) => !v)}
                      className="rounded-md border border-[var(--lp-hairline)] px-2 py-0.5 text-[11px] hover:border-[var(--lp-border-hover)] text-[var(--lp-ink)]"
                    >
                      {webModeActive ? "Docs + Web" : "Docs Only"}
                    </button>
                    <RotateCcw
                      className="w-3.5 h-3.5 opacity-60 cursor-pointer"
                      aria-hidden="true"
                      onClick={() => setWebModeActive(false)}
                    />
                  </div>
                </div>

                {artifactTab === "preview" ? (
                  <div className="p-5 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--lp-ink-muted)]">
                          WORKSPACE / VENDOR_MSA.DOCX
                        </div>
                        <div className="text-base font-medium mt-0.5">Source grounding</div>
                        <div className="text-xs text-[var(--lp-ink-muted)]">
                          A clear split between file facts and live web answers.
                        </div>
                      </div>
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium shrink-0"
                        style={{
                          background: webModeActive ? "var(--lp-web-dim)" : "var(--lp-emerald-dim)",
                          color: webModeActive ? "var(--lp-web)" : "var(--lp-emerald)",
                        }}
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-current" aria-hidden="true" />
                        {webModeActive ? "Docs + Web" : "Docs grounded"}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="rounded-xl border border-[var(--lp-hairline)] bg-[var(--lp-ground)] p-3">
                        <div className="text-[11px] text-[var(--lp-ink-muted)]">Pages read</div>
                        <div className="text-xl font-semibold mt-1">
                          12 <span className="text-xs font-normal opacity-60">/ 12</span>
                        </div>
                        <div className="text-[11px] text-[var(--lp-ink-muted)] mt-1">
                          100% context
                        </div>
                      </div>

                      <div className="rounded-xl border border-[var(--lp-hairline)] bg-[var(--lp-ground)] p-3">
                        <div className="text-[11px] text-[var(--lp-ink-muted)]">Reply status</div>
                        <div className="text-sm font-mono font-semibold mt-2 text-[var(--lp-emerald)]">
                          ANSWERED
                        </div>
                        <div className="h-1 rounded-full bg-[var(--lp-elevated-2)] mt-2 overflow-hidden">
                          <div className="h-full w-4/5 bg-[var(--lp-emerald)]" />
                        </div>
                      </div>

                      <div className="rounded-xl border border-[var(--lp-hairline)] bg-[var(--lp-ground)] p-3">
                        <div className="text-[11px] text-[var(--lp-ink-muted)]">Web lookup</div>
                        <div className="text-sm font-semibold mt-2">
                          {webModeActive ? "Requested" : "Paused"}
                        </div>
                        <div className="text-[11px] text-[var(--lp-ink-muted)] mt-1">
                          {webModeActive ? "Cyan card on" : "Click to allow"}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl border border-[var(--lp-hairline)] bg-[var(--lp-ground)] p-3.5">
                      <div className="flex items-center justify-between mb-3">
                        <div>
                          <div className="text-xs font-medium">Citation confidence by page</div>
                          <div className="text-[11px] text-[var(--lp-ink-muted)]">
                            Toggle Docs Only / Docs + Web above to inspect separation
                          </div>
                        </div>
                      </div>
                      <div className="grid grid-cols-6 gap-2 items-end h-24 pt-2">
                        {BAR_HEIGHTS.map((h, i) => (
                          <div key={BAR_LABELS[i]} className="flex flex-col items-center gap-1.5 h-full justify-end">
                            <div
                              className="w-full rounded-t-md transition-all duration-300"
                              style={{
                                height: `${h}%`,
                                background:
                                  i === 5 && webModeActive
                                    ? "var(--lp-web)"
                                    : "var(--lp-emerald)",
                                opacity: 0.35 + i * 0.12,
                              }}
                            />
                            <span className="text-[10px] text-[var(--lp-ink-muted)]">
                              {BAR_LABELS[i]}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <pre className="p-5 font-mono text-xs leading-relaxed text-[var(--lp-ink-sec)] overflow-x-auto">
                    {JSON.stringify(
                      {
                        status: "ANSWERED",
                        document: "Vendor_MSA.docx",
                        section: "§8.2 Term & Renewal",
                        answer:
                          "Written opt-out notice must be sent at least 45 days prior to annual renewal.",
                        webSearchRequested: webModeActive,
                      },
                      null,
                      2,
                    )}
                  </pre>
                )}
              </div>
            </div>

            {/* 3x3 Capability Grid (LibreChat step_6_shot_8) */}
            <h3 className="sr-only">Core capabilities</h3>
            <div className="lp-bento-grid">
              {CAPABILITY_CARDS.map((card) => {
                const Icon = card.icon;
                return (
                  <Link key={card.title} href={card.href} className="lp-bento-card">
                    <div className="lp-bento-top">
                      <Icon className="w-4 h-4" aria-hidden="true" />
                      <ArrowUpRight className="w-3.5 h-3.5 opacity-70" aria-hidden="true" />
                    </div>
                    <div>
                      <h4 className="lp-bento-title">{card.title}</h4>
                      <p className="lp-bento-desc">{card.desc}</p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        {/* 6. Community / Architecture Stats Section (LibreChat final_step_24) */}
        <section id="privacy" className="lp-section">
          <div className="lp-container">
            <div className="lp-intro-split">
              <h2 className="lp-h2">
                Private by design,
                <br />
                built for context
              </h2>
              <div>
                <p className="lp-lead mb-5">
                  Your documents are only used to answer your questions, with instant file and
                  account deletion whenever you choose.
                </p>
                <div className="flex flex-wrap gap-6">
                  <Link href="/privacy" className="lp-inline-link mt-0">
                    <Lock className="w-4 h-4" aria-hidden="true" />
                    <span>Privacy</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </Link>
                  <Link href="/signup" className="lp-inline-link mt-0">
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                    <span>Get Started</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>

            <div className="lp-stats-row">
              <div>
                <div className="lp-stat-num">100%</div>
                <div className="lp-stat-label">Whole document in context</div>
              </div>
              <div>
                <div className="lp-stat-num">0</div>
                <div className="lp-stat-label">Unrequested web lookups</div>
              </div>
              <div>
                <div className="lp-stat-num">3</div>
                <div className="lp-stat-label">Clear source verification states</div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* 7. Multi-Band Footer + Giant Wordmark (step_6_shot_9 + step_6_shot_10) */}
      <footer className="lp-footer">
        <div className="lp-container">
          <div className="lp-footer-cta">
            <h2 className="lp-h2">
              Start building
              <br />
              with Contexta
            </h2>

            <div className="lp-footer-cta-right">
              <p className="lp-lead text-sm">
                Get up and running in seconds with your free document workspace
              </p>
              <button
                type="button"
                className="lp-footer-btn"
                onClick={() => {
                  if (signedInEmail) {
                    router.push("/dashboard");
                  } else {
                    openAuthModal("signup");
                  }
                }}
              >
                <span>Quickstart Guide</span>
                <span className="lp-footer-btn-badge" aria-hidden="true">
                  <ArrowUpRight className="w-4 h-4" />
                </span>
              </button>
            </div>
          </div>

          <div className="lp-footer-cols">
            <div>
              <div className="lp-footer-col-title">About</div>
              <ul className="lp-footer-list">
                <li>
                  <a href="#top" className="lp-footer-link">
                    About
                  </a>
                </li>
                <li>
                  <a href="#capabilities" className="lp-footer-link">
                    Features
                  </a>
                </li>
                <li>
                  <a href="#privacy" className="lp-footer-link">
                    Architecture
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <div className="lp-footer-col-title">Resources</div>
              <ul className="lp-footer-list">
                <li>
                  <a href="#workspace" className="lp-footer-link">
                    Workspace
                  </a>
                </li>
                <li>
                  <a href="#providers" className="lp-footer-link">
                    Supported Models
                  </a>
                </li>
                <li>
                  <a href="#sources" className="lp-footer-link">
                    Web Grounding
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <div className="lp-footer-col-title">Workspace</div>
              <ul className="lp-footer-list">
                <li>
                  <Link href="/signup" className="lp-footer-link">
                    Get Started
                  </Link>
                </li>
                <li>
                  <Link href="/login" className="lp-footer-link">
                    Sign In
                  </Link>
                </li>
                <li>
                  <Link href="/dashboard" className="lp-footer-link">
                    Dashboard
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <div className="lp-footer-col-title">Security</div>
              <ul className="lp-footer-list">
                <li>
                  <Link href="/settings" className="lp-footer-link">
                    Encrypted BYOK
                  </Link>
                </li>
                <li>
                  <a href="#privacy" className="lp-footer-link">
                    Instant Deletion
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <div className="lp-footer-col-title">Account</div>
              <ul className="lp-footer-list">
                <li>
                  <Link href="/verify" className="lp-footer-link">
                    Verify Email
                  </Link>
                </li>
                <li>
                  <Link href="/forgot-password" className="lp-footer-link">
                    Reset Password
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <div className="lp-footer-col-title">Legal</div>
              <ul className="lp-footer-list">
                <li>
                  <Link href="/terms" className="lp-footer-link">
                    Terms of Service
                  </Link>
                </li>
                <li>
                  <Link href="/privacy" className="lp-footer-link">
                    Privacy policy
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="lp-wordmark-wrap" aria-hidden="true">
            <div className="lp-wordmark">Contexta</div>
          </div>

          <div className="lp-footer-bottom">
            <span>&copy; {new Date().getFullYear()} Contexta</span>
            <div className="flex items-center gap-4 text-[var(--lp-ink-muted)]">
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noreferrer"
                aria-label="Contexta GitHub repository"
                title="GitHub"
                className="lp-footer-link"
              >
                <GitHubMark className="w-4 h-4" />
              </a>
            </div>
          </div>
        </div>
      </footer>

      <LandingAuthModal
        open={authOpen}
        mode={authMode}
        onModeChange={setAuthMode}
        onOpenChange={setAuthOpen}
      />
    </div>
  );
}
