"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { authApi } from "@/lib/api";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ContextaEmblem } from "./contexta-emblem";

export type AuthModalMode = "signup" | "signin";

interface LandingAuthModalProps {
  open: boolean;
  mode: AuthModalMode;
  onModeChange: (mode: AuthModalMode) => void;
  onOpenChange: (open: boolean) => void;
}

export function LandingAuthModal({
  open,
  mode,
  onModeChange,
  onOpenChange,
}: LandingAuthModalProps) {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [googleLoading, setGoogleLoading] = React.useState(false);
  const [resending, setResending] = React.useState(false);
  const [error, setError] = React.useState("");
  const [verificationSent, setVerificationSent] = React.useState(false);

  React.useEffect(() => {
    if (!open) {
      setError("");
      setVerificationSent(false);
    }
  }, [open, mode]);

  const isSignup = mode === "signup";

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading) return;
    setError("");

    const trimmedEmail = email.trim();
    if (isSignup && password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setLoading(true);
    try {
      if (isSignup) {
        await authApi.signup({ email: trimmedEmail, password });
        setVerificationSent(true);
        toast.success("Verification email sent.");
      } else {
        await authApi.login({ email: trimmedEmail, password });
        onOpenChange(false);
        router.push("/dashboard");
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isSignup
            ? "Could not create your account. Please try again."
            : "Sign in failed. Please check your credentials.",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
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
      setError("Google sign-in did not return a redirect URL.");
    } catch (err) {
      const appErr = err as { status?: number; message?: string } | null;
      if (appErr?.status === 404) {
        setError("Google sign-in is not configured on the server yet. Use email and password.");
      } else {
        setError(err instanceof Error ? err.message : "Google sign-in failed.");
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
      toast.error(err instanceof Error ? err.message : "Could not resend verification email.");
    } finally {
      setResending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[420px] rounded-[8px] border-[var(--lp-edge-strong)] bg-[var(--lp-panel-solid)] p-0 text-[var(--lp-ink)]">
        <div className="flex items-center gap-2.5 border-b border-[var(--lp-edge)] px-5 py-4 pr-12">
          <ContextaEmblem size="sm" />
          <DialogTitle className="font-mono text-[14px] font-semibold text-[var(--lp-ink)]">
            {verificationSent
              ? "Check your email"
              : isSignup
                ? "Create your free account"
                : "Sign in to Contexta"}
          </DialogTitle>
        </div>

        <div className="p-5">
          {verificationSent ? (
            <div className="text-center">
              <span
                aria-hidden="true"
                className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[var(--success-soft)] text-[var(--success)]"
              >
                <CheckCircle2 className="h-5 w-5" />
              </span>
              <DialogDescription className="mt-3 text-[13.5px] text-[var(--lp-ink-sec)]">
                We sent a verification code to{" "}
                <strong className="font-medium text-[var(--lp-ink)]">{email}</strong>.
              </DialogDescription>
              <div className="mt-5 flex flex-col gap-2">
                <Link
                  href={`/verify?email=${encodeURIComponent(email.trim())}`}
                  className="lp-btn-primary w-full"
                  onClick={() => onOpenChange(false)}
                >
                  <span>Enter verification code</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => void handleResend()}
                  aria-disabled={resending}
                >
                  {resending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  {resending ? "Resending…" : "Resend email"}
                </Button>
              </div>
            </div>
          ) : (
            <>
              <DialogDescription className="sr-only">
                {isSignup
                  ? "Sign up for a free Contexta account."
                  : "Sign in with your Contexta email and password."}
              </DialogDescription>

              <div
                role="alert"
                className={
                  error
                    ? "mb-4 flex items-start gap-2 rounded-[6px] border border-[var(--danger)]/35 bg-[var(--danger-soft)] p-3 text-[12.5px] text-[var(--danger-text)]"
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
                className="w-full rounded-[4px] border-[var(--lp-edge-strong)] bg-transparent text-[var(--lp-ink)] hover:bg-[var(--lp-edge)]"
                onClick={() => void handleGoogle()}
                aria-disabled={loading || googleLoading}
              >
                {googleLoading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {googleLoading ? "Connecting…" : "Continue with Google"}
              </Button>

              <div className="relative my-4 flex items-center justify-center">
                <div className="w-full border-t border-[var(--lp-edge)]" />
                <span className="relative z-10 bg-[var(--lp-panel-solid)] px-3 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--lp-ink-muted)]">
                  or
                </span>
              </div>

              <form onSubmit={handleSubmit} className="space-y-3.5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="lp-auth-email"
                    className="block font-mono text-[12px] text-[var(--lp-ink-sec)]"
                  >
                    Work or personal email
                  </label>
                  <Input
                    id="lp-auth-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@domain.com"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                    className="rounded-[4px] border-[var(--lp-edge-strong)] bg-[var(--lp-ground)] text-[var(--lp-ink)]"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="lp-auth-password"
                      className="block font-mono text-[12px] text-[var(--lp-ink-sec)]"
                    >
                      Password
                    </label>
                    {!isSignup && (
                      <Link
                        href="/forgot-password"
                        onClick={() => onOpenChange(false)}
                        className="font-mono text-[11.5px] text-[var(--lp-doc-bright)] hover:underline"
                      >
                        Forgot password?
                      </Link>
                    )}
                  </div>
                  <Input
                    id="lp-auth-password"
                    type="password"
                    autoComplete={isSignup ? "new-password" : "current-password"}
                    placeholder="At least 8 characters"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    minLength={isSignup ? 8 : 1}
                    required
                    className="rounded-[4px] border-[var(--lp-edge-strong)] bg-[var(--lp-ground)] text-[var(--lp-ink)]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="lp-btn-primary w-full disabled:opacity-60"
                >
                  {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  {isSignup ? "Start free, no card" : "Sign in"}
                </button>
              </form>

              <div className="mt-4 flex flex-col items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onModeChange(isSignup ? "signin" : "signup")}
                  className="lp-text-btn"
                >
                  {isSignup ? "Already have an account? Sign in" : "Need an account? Sign up free"}
                </button>
                <Link
                  href={isSignup ? "/signup" : "/login"}
                  onClick={() => onOpenChange(false)}
                  className="font-mono text-[11.5px] text-[var(--lp-ink-muted)] hover:underline"
                >
                  Open full {isSignup ? "sign up" : "sign in"} page
                </Link>
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
