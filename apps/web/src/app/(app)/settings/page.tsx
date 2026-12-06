"use client";

import * as React from "react";
import { usageApi } from "@/lib/api";
import { ByokKeyForm } from "@/components/byok-key-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Key, AlertCircle, Info } from "lucide-react";
import { cn } from "@/lib/utils";

export default function SettingsPage() {
  const [usage, setUsage] = React.useState<{
    freeTokensUsed: number;
    freeTokensCap: number;
    freeTokensRemaining: number;
    freeQuestionsUsed?: number;
    freeQuestionsCap?: number;
    freeQuestionsRemaining?: number;
    hasOwnKey: boolean;
    keyRequired: boolean;
  } | null>(null);

  const [loading, setLoading] = React.useState(true);

  const fetchUsage = React.useCallback(async () => {
    try {
      const u = await usageApi.get();
      setUsage(u);
    } catch {
      // Keep the loading skeleton rather than inventing numbers.
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    fetchUsage();
  }, [fetchUsage]);

  const hasOwnKey = usage?.hasOwnKey ?? false;
  const questionsCap = usage?.freeQuestionsCap ?? 10;
  const questionsUsed =
    usage?.freeQuestionsUsed ??
    Math.max(0, questionsCap - (usage?.freeQuestionsRemaining ?? questionsCap));
  const questionsLeft =
    usage?.freeQuestionsRemaining ?? Math.max(0, questionsCap - questionsUsed);
  const pct =
    questionsCap > 0 ? Math.min(100, Math.round((questionsUsed / questionsCap) * 100)) : 0;

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-[800px] space-y-6">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Settings &amp; Usage
          </h1>
          <p className="mt-1 text-[15px] text-[var(--text-secondary)]">
            Manage your LLM provider key and review your free questions.
          </p>
        </div>

        {/* Free question allowance */}
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div>
              <CardTitle>Free Questions</CardTitle>
              <CardDescription>
                Every account includes a small number of free questions before a personal key is
                required.
              </CardDescription>
            </div>
            <Badge variant={hasOwnKey ? "success" : "accent"}>
              {hasOwnKey ? "BYOK Active" : "Free Tier"}
            </Badge>
          </CardHeader>

          <CardContent>
            {loading ? (
              <div className="space-y-3">
                <Skeleton className="h-7 w-48" />
                <Skeleton className="h-2 w-full" />
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-2">
                    <span className="text-[32px] font-semibold tracking-tight text-[var(--text-primary)]">
                      {questionsLeft.toLocaleString()}
                    </span>
                    <span className="text-[13px] text-[var(--text-secondary)]">
                      questions left of {questionsCap.toLocaleString()}
                    </span>
                  </div>
                  <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                    {pct}% used
                  </span>
                </div>

                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-secondary)]">
                  <div
                    className={cn(
                      "h-full rounded-full transition-[width] duration-300 ease-apple",
                      pct > 90
                        ? "bg-[var(--danger)]"
                        : pct > 75
                        ? "bg-[var(--warning)]"
                        : "bg-[var(--accent)]",
                    )}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                {!hasOwnKey && questionsLeft <= 0 && (
                  <div className="rounded-[14px] border border-[var(--warning)]/30 bg-[var(--warning)]/10 p-3.5 text-[13px] text-[var(--text-primary)] flex items-start gap-2.5">
                    <AlertCircle className="h-4 w-4 text-[var(--warning)] shrink-0 mt-0.5" strokeWidth={1.5} />
                    <span>
                      Free questions used up. Add your own LLM API key below to keep asking.
                    </span>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* BYOK */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Key className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.5} />
              <CardTitle>Bring Your Own Key</CardTitle>
            </div>
            <CardDescription>
              Gemini, OpenAI, Anthropic, or any OpenAI-compatible endpoint. Your key stays encrypted
              and is never sent back to the browser.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <ByokKeyForm onUpdated={fetchUsage} />
          </CardContent>
        </Card>

        {/* Privacy */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Info className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.5} />
              <CardTitle>Privacy &amp; Data Disclosure</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-2 text-[14px] leading-relaxed text-[var(--text-secondary)]">
            <p>
              On the free tier, document passages and queries are processed using Google&apos;s
              Gemini API free tier, and Google may use that content to improve its products.
            </p>
            <p>
              Add your own key for private or confidential documents. Your content is then sent to
              the provider you chose under their terms.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
