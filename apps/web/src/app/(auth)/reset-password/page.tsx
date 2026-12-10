"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, ArrowRight, CheckCircle2, Loader2, Lock } from "lucide-react";
import { authApi } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState("");
  const [errorField, setErrorField] = React.useState<"password" | "confirm" | null>(null);
  const [done, setDone] = React.useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading) return;
    setError("");
    setErrorField(null);
    if (!token) {
      setError("This reset link is missing its token. Request a new link.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      setErrorField("confirm");
      document.getElementById("confirm-password")?.focus();
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      setErrorField("password");
      document.getElementById("new-password")?.focus();
      return;
    }
    setLoading(true);
    try {
      await authApi.resetPassword({ token, password });
      setDone(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "This reset link is invalid or has expired. Request a new one.",
      );
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-6 text-center shadow-dialog sm:p-7">
        <span
          aria-hidden="true"
          className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--success-soft)] text-[var(--success)]"
        >
          <CheckCircle2 className="h-6 w-6" strokeWidth={1.75} />
        </span>
        <h1 autoFocus tabIndex={-1} className="mt-4 text-[22px] font-semibold tracking-[-0.02em] text-[var(--text)] focus:outline-none">
          Password updated
        </h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--text-muted)]">
          You can now sign in with your new password.
        </p>
        <Link
          href="/login"
          className="ring-focus mt-6 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-[10px] bg-[var(--accent-strong)] px-4 text-[14px] font-medium text-white transition-colors duration-150 hover:bg-[#6d28d9]"
        >
          Sign in
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  return (
    <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-6 shadow-dialog sm:p-7">
      <h1 className="text-[24px] font-semibold tracking-[-0.02em] text-[var(--text)]">
        Choose a new password
      </h1>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--text-muted)]">
        Use at least 8 characters.
      </p>

      <div
        id="reset-error"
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
          <label
            htmlFor="new-password"
            className="block text-[13px] font-medium text-[var(--text)]"
          >
            New password
          </label>
          <div className="relative">
            <Lock
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <Input
              id="new-password"
              name="new-password"
              aria-invalid={errorField === "password"}
              aria-describedby={errorField === "password" ? "reset-error" : undefined}
              type="password"
              autoComplete="new-password"
              placeholder="At least 8 characters"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (errorField === "password") setErrorField(null);
              }}
              required
              minLength={8}
              className="pl-10"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="confirm-password"
            className="block text-[13px] font-medium text-[var(--text)]"
          >
            Confirm password
          </label>
          <div className="relative">
            <Lock
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <Input
              id="confirm-password"
              name="confirm-password"
              aria-invalid={errorField === "confirm"}
              aria-describedby={errorField === "confirm" ? "reset-error" : undefined}
              type="password"
              autoComplete="new-password"
              placeholder="Repeat the password"
              value={confirm}
              onChange={(event) => {
                setConfirm(event.target.value);
                if (errorField === "confirm") setErrorField(null);
              }}
              required
              minLength={8}
              className="pl-10"
            />
          </div>
        </div>

        <Button type="submit" className="w-full" aria-disabled={loading}>
          {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {loading ? "Saving…" : "Update password"}
        </Button>
      </form>

      <Link
        href="/forgot-password"
        className="ring-focus mt-5 inline-flex rounded text-[13px] text-[var(--text-muted)] hover:text-[var(--text)]"
      >
        Request a new link
      </Link>
    </div>
  );
}

export default function ResetPasswordPage() {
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
      <ResetPasswordForm />
    </React.Suspense>
  );
}
