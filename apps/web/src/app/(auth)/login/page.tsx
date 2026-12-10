"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Lock, Mail } from "lucide-react";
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

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [googleLoading, setGoogleLoading] = React.useState(false);
  const [error, setError] = React.useState("");

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading) return;
    setError("");
    setLoading(true);
    try {
      await authApi.login({ email: email.trim(), password });
      router.push("/dashboard");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Sign in failed. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (googleLoading || loading) return;
    setError("");
    setGoogleLoading(true);
    try {
      const callbackURL = `${
        process.env.NEXT_PUBLIC_APP_URL || window.location.origin
      }/dashboard`;
      const res = await authApi.googleLogin(callbackURL);
      if (res.url) {
        window.location.href = res.url;
        return;
      }
      setError("Google sign-in did not return a redirect URL.");
    } catch (err) {
      const appErr = err as { status?: number; message?: string } | null;
      if (appErr?.status === 404) {
        setError(
          "Google sign-in is not configured on the server yet. Use email and password for now.",
        );
      } else {
        setError(
          err instanceof Error ? err.message : "Google sign-in failed. Please try again.",
        );
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-6 shadow-dialog sm:p-7">
      <h1 className="text-[24px] font-semibold tracking-[-0.02em] text-[var(--text)]">
        Welcome back
      </h1>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--text-muted)]">
        Sign in to your documents, chats and saved history.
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
        onClick={() => void handleGoogleLogin()}
        aria-disabled={loading || googleLoading}
      >
        {googleLoading ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <GoogleMark />
        )}
        {googleLoading ? "Connecting…" : "Continue with Google"}
      </Button>

      <div className="relative my-5 flex items-center justify-center">
        <div className="w-full border-t border-[var(--border)]" />
        <span className="relative z-10 bg-[var(--surface)] px-3 text-[11.5px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
          or
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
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
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="password"
              className="block text-[13px] font-medium text-[var(--text)]"
            >
              Password
            </label>
            <Link
              href="/forgot-password"
              className="ring-focus rounded text-[12.5px] font-medium text-[var(--accent-text)] hover:underline"
            >
              Forgot password?
            </Link>
          </div>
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
              autoComplete="current-password"
              placeholder="Your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              className="pl-10"
            />
          </div>
        </div>

        <Button type="submit" className="w-full" aria-disabled={loading}>
          {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {loading ? "Signing in…" : "Sign in"}
        </Button>
      </form>

      <p className="mt-5 text-center text-[13px] text-[var(--text-muted)]">
        New to Contexta?{" "}
        <Link
          href="/signup"
          className="ring-focus rounded font-medium text-[var(--accent-text)] hover:underline"
        >
          Create an account
        </Link>
      </p>
      <p className="mt-2 text-center text-[12px] text-[var(--text-muted)]">
        No account yet?{" "}
        <Link href="/demo" className="ring-focus rounded underline-offset-2 hover:underline">
          Try the demo
        </Link>
      </p>
    </div>
  );
}
