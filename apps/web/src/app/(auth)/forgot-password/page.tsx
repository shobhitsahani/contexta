"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2, Mail } from "lucide-react";
import { authApi } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function ForgotPasswordPage() {
  const [email, setEmail] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState("");
  const [sent, setSent] = React.useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading) return;
    setError("");
    setLoading(true);
    try {
      await authApi.forgotPassword({ email: email.trim() });
      setSent(true);
    } catch {
      // Do not reveal whether an account exists.
      setSent(true);
    } finally {
      setLoading(false);
    }
  };

  if (sent) {
    return (
      <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-6 text-center shadow-dialog sm:p-7">
        <span
          aria-hidden="true"
          className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)]"
        >
          <CheckCircle2 className="h-6 w-6" strokeWidth={1.75} />
        </span>
        <h1 autoFocus tabIndex={-1} className="mt-4 text-[22px] font-semibold tracking-[-0.02em] text-[var(--text)] focus:outline-none">
          Check your inbox
        </h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--text-muted)]">
          If an account exists for{" "}
          <strong className="font-medium text-[var(--text)]">{email}</strong>, a password
          reset link is on its way.
        </p>
        <Link
          href="/login"
          className="ring-focus mt-6 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-[10px] border border-[var(--border)] px-4 text-[14px] font-medium text-[var(--text)] transition-colors duration-150 hover:bg-[var(--surface-2)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-6 shadow-dialog sm:p-7">
      <h1 className="text-[24px] font-semibold tracking-[-0.02em] text-[var(--text)]">
        Reset your password
      </h1>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--text-muted)]">
        Enter your email and we&apos;ll send a recovery link.
      </p>

      <div
        role="alert"
        className={
          error
            ? "mt-4 flex items-start gap-2 rounded-[10px] border border-[var(--danger)]/25 bg-[var(--danger-soft)] p-3 text-[13px] text-[var(--danger-text)]"
            : "sr-only"
        }
      >
        {error && (
          <>
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </>
        )}
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="email" className="block text-[13px] font-medium text-[var(--text)]">
            Email
          </label>
          <div className="relative">
            <Mail
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <Input
              id="email"
              name="email"
              spellCheck={false}
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              className="pl-10"
            />
          </div>
        </div>
        <Button type="submit" className="w-full" aria-disabled={loading}>
          {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {loading ? "Sending…" : "Send reset link"}
        </Button>
      </form>

      <Link
        href="/login"
        className="ring-focus mt-5 inline-flex items-center gap-1.5 rounded text-[13px] text-[var(--text-muted)] hover:text-[var(--text)]"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to sign in
      </Link>
    </div>
  );
}
