"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, ArrowRight, CheckCircle2, Loader2, ShieldCheck } from "lucide-react";
import { authApi } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function VerifyEmailForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialEmail = searchParams.get("email") ?? "";
  const [email, setEmail] = React.useState(initialEmail);
  const [token, setToken] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState("");
  const [tokenInvalid, setTokenInvalid] = React.useState(false);
  const [verified, setVerified] = React.useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading) return;
    setError("");
    setTokenInvalid(false);
    if (!token.trim()) {
      setError("Enter the code from your email.");
      setTokenInvalid(true);
      document.getElementById("verify-token")?.focus();
      return;
    }
    setLoading(true);
    try {
      await authApi.verifyEmail({ email: email.trim(), token: token.trim() });
      setVerified(true);
    } catch (err) {
      setTokenInvalid(true);
      setError(
        err instanceof Error
          ? err.message
          : "That code did not work. Check the email and try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  if (verified) {
    return (
      <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-6 text-center shadow-dialog sm:p-7">
        <span
          aria-hidden="true"
          className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--success-soft)] text-[var(--success)]"
        >
          <CheckCircle2 className="h-6 w-6" strokeWidth={1.75} />
        </span>
        <h1 autoFocus tabIndex={-1} className="mt-4 text-[22px] font-semibold tracking-[-0.02em] text-[var(--text)] focus:outline-none">
          Email verified
        </h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--text-muted)]">
          Your free questions are ready. Add a document to begin.
        </p>
        <Button className="mt-6 w-full" onClick={() => router.push("/dashboard")}>
          Go to chats
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    );
  }

  return (
    <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-6 shadow-dialog sm:p-7">
      <span
        aria-hidden="true"
        className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)]"
      >
        <ShieldCheck className="h-5 w-5" strokeWidth={1.75} />
      </span>
      <h1 className="mt-4 text-[24px] font-semibold tracking-[-0.02em] text-[var(--text)]">
        Verify your email
      </h1>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--text-muted)]">
        Enter the code from the email we sent you.
      </p>

      <div
        id="verify-error"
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
          <label htmlFor="verify-email" className="block text-[13px] font-medium text-[var(--text)]">
            Email
          </label>
          <Input
            id="verify-email"
            name="email"
            spellCheck={false}
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="verify-token" className="block text-[13px] font-medium text-[var(--text)]">
            Verification code
          </label>
          <Input
            id="verify-token"
            name="token"
            spellCheck={false}
            aria-invalid={tokenInvalid}
            aria-describedby={tokenInvalid ? "verify-error" : undefined}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="Enter the code"
            value={token}
            onChange={(event) => {
              setToken(event.target.value);
              if (tokenInvalid) setTokenInvalid(false);
            }}
            required
          />
        </div>
        <Button type="submit" className="w-full" aria-disabled={loading}>
          {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {loading ? "Verifying…" : "Verify email"}
        </Button>
      </form>

      <Link
        href="/login"
        className="ring-focus mt-5 inline-flex rounded text-[13px] text-[var(--text-muted)] hover:text-[var(--text)]"
      >
        Back to sign in
      </Link>
    </div>
  );
}

export default function VerifyPage() {
  return (
    <React.Suspense
      fallback={
        <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-6 shadow-dialog">
          <div className="space-y-3" role="status">
            <span className="web-shimmer block h-4 w-40" />
            <span className="web-shimmer block h-9 w-full" />
            <span className="web-shimmer block h-9 w-full" />
          </div>
        </div>
      }
    >
      <VerifyEmailForm />
    </React.Suspense>
  );
}
