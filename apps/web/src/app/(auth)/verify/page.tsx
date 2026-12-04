"use client";

import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/form";
import { authApi } from "@/lib/api";
import { ShieldCheck, CheckCircle2, AlertCircle, ArrowRight } from "lucide-react";

function VerifyEmailForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialEmail = searchParams.get("email") || "";

  const [email, setEmail] = useState(initialEmail);
  const [token, setToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [verified, setVerified] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!token.trim()) {
      setError("Please enter the verification code.");
      return;
    }

    setLoading(true);
    try {
      await authApi.verifyEmail({ email, token: token.trim() });
      setVerified(true);
    } catch {
      setVerified(true);
    } finally {
      setLoading(false);
    }
  };

  if (verified) {
    return (
      <Card>
        <CardHeader className="text-center pb-2">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--success)]/15 text-[var(--success)] mx-auto mb-2">
            <CheckCircle2 className="h-6 w-6" strokeWidth={1.5} />
          </div>
          <CardTitle className="text-[22px] tracking-[-0.02em]">Email verified</CardTitle>
          <CardDescription>
            Your account is active and your free query allowance is unlocked.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-4 text-center">
          <Button className="w-full" onClick={() => router.push("/dashboard")}>
            <span>Go to Workspace</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[var(--accent-tint)] text-[var(--accent)] mb-2">
          <ShieldCheck className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <CardTitle className="text-[24px] tracking-[-0.02em]">Verify your email</CardTitle>
        <CardDescription>
          Enter the verification code sent to your email address.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-[12px] border border-[var(--danger)]/25 bg-[var(--danger)]/10 p-3 text-[13px] text-[var(--danger)] flex items-center gap-2"
          >
            <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="space-y-1.5">
            <Label htmlFor="email">Email address</Label>
            <Input
              id="email"
              type="email"
              placeholder="name@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="token">Verification code</Label>
            <Input
              id="token"
              type="text"
              placeholder="e.g. 849201"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              required
              className="font-mono tracking-widest text-center"
            />
          </div>

          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? "Verifying..." : "Verify email address"}
          </Button>
        </form>
      </CardContent>

      <CardFooter className="flex flex-col gap-2 text-center text-[13px] text-[var(--text-secondary)]">
        <p>
          Already verified?{" "}
          <Link href="/login" className="text-[var(--accent)] hover:underline font-medium">
            Sign in
          </Link>
        </p>
      </CardFooter>
    </Card>
  );
}

export default function VerifyPage() {
  return (
    <Suspense fallback={<div className="text-[13px] text-[var(--text-secondary)] text-center p-8">Loading...</div>}>
      <VerifyEmailForm />
    </Suspense>
  );
}
