"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight, CheckCircle2, Loader2, Lock, Mail, User } from "lucide-react";
import { toast } from "sonner";
import { authApi } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function GoogleMark() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
      />
    </svg>
  );
}

export default function SignupPage() {
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [googleLoading, setGoogleLoading] = React.useState(false);
  const [resending, setResending] = React.useState(false);
  const [error, setError] = React.useState("");
  const [sent, setSent] = React.useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading) return;
    setError("");
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setLoading(true);
    try {
      await authApi.signup({ name: name.trim() || undefined, email: email.trim(), password });
      setSent(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not create your account. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignup = async () => {
    if (googleLoading || loading) return;
    setError("");
    setGoogleLoading(true);
    try {
      const callbackURL = `${
        process.env.NEXT_PUBLIC_APP_URL || window.location.origin
      }/dashboard`;
      const res = await authApi.googleLogin(callbackURL);
      if (res?.url) {
        window.location.href = res.url;
        return;
      }
      setError("Google sign-up did not return a redirect URL.");
    } catch (err) {
      const appErr = err as { status?: number; message?: string } | null;
      if (appErr?.status === 404) {
        setError(
          "Google sign-in is not configured on the server yet. Use email and password for now.",
        );
      } else {
        setError(
          err instanceof Error
            ? err.message
            : "Google sign-up failed. Please try again.",
        );
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleResend = async () => {
    if (resending) return;
    setResending(true);
    try {
      await authApi.resendVerification(email.trim());
      toast.success("A new verification email is on its way.");
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Could not resend the verification email.",
      );
    } finally {
      setResending(false);
    }
  };

  if (sent) {
    return (
      <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-6 text-center shadow-dialog sm:p-7">
        <span
          aria-hidden="true"
          className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--success-soft)] text-[var(--success)]"
        >
          <CheckCircle2 className="h-6 w-6" strokeWidth={1.75} />
        </span>
        <h1 autoFocus tabIndex={-1} className="mt-4 text-[22px] font-semibold tracking-[-0.02em] text-[var(--text)] focus:outline-none">
          Check your email
        </h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--text-muted)]">
          We sent a verification code to{" "}
          <strong className="font-medium text-[var(--text)]">{email}</strong>.
        </p>
        <div className="mt-6 flex flex-col gap-2">
          <Link
            href={`/verify?email=${encodeURIComponent(email)}`}
            className="ring-focus inline-flex min-h-[40px] items-center justify-center gap-2 rounded-[10px] bg-[var(--accent-strong)] px-4 text-[14px] font-medium text-white transition-colors duration-150 hover:bg-[#6d28d9]"
          >
            Enter verification code
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Button
            variant="ghost"
            onClick={() => void handleResend()}
            aria-disabled={resending}
          >
            {resending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {resending ? "Resending…" : "Resend email"}
          </Button>
          <Link
            href="/login"
            className="ring-focus rounded py-2 text-[13px] text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            Back to sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-6 shadow-dialog sm:p-7">
      <h1 className="text-[24px] font-semibold tracking-[-0.02em] text-[var(--text)]">
        Create your account
      </h1>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--text-muted)]">
        Five documents per chat and ten free questions to start. No card.
      </p>

      <div
        role="alert"
        className={
          error
            ? "mt-4 flex items-start gap-2 rounded-[10px] border border-[var(--danger)]/25 bg-[var(--danger-soft)] p-3 text-[13px] leading-relaxed text-[var(--danger-text)]"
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

      <Button
        type="button"
        variant="outline"
        className="mt-5 w-full"
        onClick={() => void handleGoogleSignup()}
        aria-disabled={loading || googleLoading}
      >
        {googleLoading ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <GoogleMark />
        )}
        {googleLoading ? "Connecting…" : "Sign up with Google"}
      </Button>

      <div className="relative my-5 flex items-center justify-center">
        <div className="w-full border-t border-[var(--border)]" />
        <span className="relative z-10 bg-[var(--surface)] px-3 text-[11.5px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
          or
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="name" className="block text-[13px] font-medium text-[var(--text)]">
            Name <span className="font-normal text-[var(--text-muted)]">(optional)</span>
          </label>
          <div className="relative">
            <User
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <Input
              id="name"
              name="name"
              autoComplete="name"
              placeholder="Your name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="pl-10"
            />
          </div>
        </div>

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

        <div className="space-y-1.5">
          <label
            htmlFor="password"
            className="block text-[13px] font-medium text-[var(--text)]"
          >
            Password
          </label>
          <div className="relative">
            <Lock
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              placeholder="At least 8 characters"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={8}
              className="pl-10"
            />
          </div>
        </div>

        <Button type="submit" className="w-full" aria-disabled={loading}>
          {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {loading ? "Creating account…" : "Create account"}
        </Button>
      </form>

      <p className="mt-5 text-center text-[13px] text-[var(--text-muted)]">
        Already have an account?{" "}
        <Link
          href="/login"
          className="ring-focus rounded font-medium text-[var(--accent-text)] hover:underline"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
