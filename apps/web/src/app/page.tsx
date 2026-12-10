import Link from "next/link";
import { ArrowRight, FileText, MessageSquare, Sparkles } from "lucide-react";
import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";

const STEPS = [
  {
    title: "Upload",
    body: "Add a PDF, DOCX or TXT file to a chat. We read the whole document.",
    icon: FileText,
  },
  {
    title: "Ask",
    body: "Ask in your own words. Contexta keeps the full document in view.",
    icon: MessageSquare,
  },
  {
    title: "Get answers",
    body: "See what is in your documents, and search the web only when you ask.",
    icon: Sparkles,
  },
];

export default function LandingPage() {
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-[-220px] h-[520px] w-[820px] max-w-[140vw] -translate-x-1/2 rounded-full bg-[var(--accent)]/20 blur-[130px]"
      />

      <header className="relative z-10 mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5 sm:px-8">
        <Brand />
        <div className="flex items-center gap-2">
          <Link
            href="/login"
            className="ring-focus hidden min-h-[40px] items-center rounded-[8px] px-3 text-[13.5px] font-medium text-[var(--text-muted)] transition-colors duration-150 hover:text-[var(--text)] sm:inline-flex"
          >
            Sign in
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="relative z-10 flex flex-1 flex-col items-center justify-center px-5 py-12 text-center focus:outline-none sm:px-8">
        <p className="hero-enter text-[12px] font-medium uppercase tracking-[0.16em] text-[var(--accent-text)]">
          Full-context answers
        </p>
        <h1 className="hero-enter hero-delay-1 mt-4 max-w-[820px] text-balance text-[40px] font-semibold leading-[1.06] tracking-[-0.03em] sm:text-[64px]">
          AI that understands your context
        </h1>
        <p className="hero-enter hero-delay-2 mt-5 max-w-[620px] text-pretty text-[16px] leading-relaxed text-[var(--text-muted)] sm:text-[17px]">
          Upload your documents. Ask anything. Get answers from them, and know when they
          come from the web.
        </p>

        <div className="hero-enter hero-delay-3 mt-8 flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:items-center">
          <Link
            href="/demo"
            className="ring-focus inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[12px] bg-[var(--accent-strong)] px-6 text-[15px] font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#6d28d9] active:scale-[0.96]"
          >
            Try the demo
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            href="/signup"
            className="ring-focus inline-flex min-h-[48px] items-center justify-center rounded-[12px] border border-[var(--border)] px-6 text-[15px] font-medium text-[var(--text)] transition-colors duration-150 hover:bg-[var(--surface)]"
          >
            Sign up
          </Link>
        </div>

        <div className="mt-16 grid w-full max-w-3xl grid-cols-1 gap-3 text-left sm:grid-cols-3">
          {STEPS.map((step, index) => {
            const Icon = step.icon;
            return (
              <div
                key={step.title}
                className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)]/70 p-4 backdrop-blur-sm"
              >
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)]"
                  >
                    <Icon className="h-4 w-4" strokeWidth={1.75} />
                  </span>
                  <span className="text-[11px] font-medium tabular-nums text-[var(--text-muted)]">
                    0{index + 1}
                  </span>
                </div>
                <h2 className="mt-3 text-[14px] font-semibold text-[var(--text)]">
                  {step.title}
                </h2>
                <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--text-muted)]">
                  {step.body}
                </p>
              </div>
            );
          })}
        </div>
      </main>

      <footer className="relative z-10 mx-auto w-full max-w-5xl px-5 pb-6 text-center text-[12px] text-[var(--text-muted)] sm:px-8 sm:text-left">
        Free plan, no card. Your documents are only used to answer your questions, and you
        can delete your account and data at any time.
      </footer>
    </div>
  );
}
