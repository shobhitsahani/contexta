import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";
import { PRIVACY_NOTICE_TEXT } from "@contexta/shared";

export const metadata = { title: "Privacy Policy — Contexta" };

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-[var(--bg)] text-[var(--text-primary)]">
      <header className="border-b border-[var(--border)]">
        <div className="mx-auto flex max-w-[760px] items-center justify-between px-6 py-4">
          <Link href="/" className="text-[17px] font-semibold tracking-tight">
            Contexta
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <article className="mx-auto max-w-[760px] space-y-6 px-6 py-12 text-[15px] leading-relaxed text-[var(--text-secondary)]">
        <div>
          <h1 className="text-[32px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Privacy Policy
          </h1>
          <p className="mt-1 text-[13px]">Last updated: December 6, 2026</p>
        </div>

        <section className="space-y-3">
          <h2 className="text-[19px] font-semibold text-[var(--text-primary)]">What Contexta stores</h2>
          <p>
            Your account email and name, the files you upload, the extracted text and embeddings
            created from them, your chats and messages, and usage counters. If you add your own
            provider key, an encrypted copy (AES-256-GCM) is stored so the API can call the provider
            on your behalf. Keys are never returned to the browser or written to logs.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-[19px] font-semibold text-[var(--text-primary)]">Free plan processing</h2>
          <p>{PRIVACY_NOTICE_TEXT}</p>
          <p>
            In practice, document text is sent to Google&apos;s Gemini API for embeddings and
            summaries, and your questions plus relevant document passages are sent to the chat model.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-[19px] font-semibold text-[var(--text-primary)]">Your own key</h2>
          <p>
            When you use your own provider key, questions and document passages go to the provider
            you chose, under that provider&apos;s terms. Web search runs only after you click
            &ldquo;Search the web&rdquo;; the query is sent to the configured search provider.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-[19px] font-semibold text-[var(--text-primary)]">Deleting your data</h2>
          <p>
            You can delete a document at any time; its file, chunks, and vectors are removed.
            Deleting your account from Settings removes your documents, chats, keys, and usage
            records. You can also export everything as JSON before deleting.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-[19px] font-semibold text-[var(--text-primary)]">Contact</h2>
          <p>
            Questions about this policy? Open an issue in the project repository or contact the
            maintainer listed there.
          </p>
        </section>
      </article>
    </main>
  );
}
