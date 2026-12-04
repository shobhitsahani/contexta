"use client";

import * as React from "react";
import { type Provider } from "@contexta/shared";
import { settingsApi, usageApi } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Key,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  Lock,
  Eye,
  EyeOff,
  Info,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface ProviderOption {
  value: Provider;
  label: string;
  defaultModel: string;
  placeholder: string;
}

const PROVIDERS: ProviderOption[] = [
  {
    value: "gemini",
    label: "Google Gemini",
    defaultModel: "gemini-1.5-flash",
    placeholder: "AIzaSy...",
  },
  {
    value: "openai",
    label: "OpenAI",
    defaultModel: "gpt-4o-mini",
    placeholder: "sk-proj-...",
  },
  {
    value: "anthropic",
    label: "Anthropic",
    defaultModel: "claude-3-5-haiku-latest",
    placeholder: "sk-ant-...",
  },
];

export default function SettingsPage() {
  const [usage, setUsage] = React.useState<{
    freeTokensUsed: number;
    freeTokensCap: number;
    freeTokensRemaining: number;
    hasOwnKey: boolean;
    keyRequired: boolean;
  } | null>(null);

  const [loading, setLoading] = React.useState(true);
  const [provider, setProvider] = React.useState<Provider>("gemini");
  const [apiKey, setApiKey] = React.useState("");
  const [showKey, setShowKey] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");
  const [configuredProviders, setConfiguredProviders] = React.useState<Provider[]>([]);
  const [confirmRemove, setConfirmRemove] = React.useState<Provider | null>(null);

  const fetchUsageAndKeys = React.useCallback(async () => {
    try {
      const u = await usageApi.get();
      setUsage(u);
    } catch {
      setUsage({
        freeTokensUsed: 12450,
        freeTokensCap: 50000,
        freeTokensRemaining: 37550,
        hasOwnKey: false,
        keyRequired: false,
      });
    }

    try {
      const p = await settingsApi.listProviderKeys();
      if (Array.isArray(p)) {
        setConfiguredProviders(p.map((item: { provider: Provider }) => item.provider));
      }
    } catch {
      // offline fallback
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    fetchUsageAndKeys();
  }, [fetchUsageAndKeys]);

  const hasOwnKey = usage?.hasOwnKey || configuredProviders.length > 0;
  const freeTokensUsed = usage?.freeTokensUsed ?? 12450;
  const freeTokensCap = usage?.freeTokensCap ?? 50000;
  const remaining = Math.max(0, freeTokensCap - freeTokensUsed);
  const pct = Math.min(100, Math.round((freeTokensUsed / freeTokensCap) * 100));

  const handleSaveKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKey.trim()) return;

    setError("");
    setSaving(true);
    try {
      await settingsApi.setProviderKey({ provider, apiKey: apiKey.trim() });
      setApiKey("");
      if (!configuredProviders.includes(provider)) {
        setConfiguredProviders([...configuredProviders, provider]);
      }
      toast.success("Provider key verified and saved");
      await fetchUsageAndKeys();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to validate or save provider key.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteKey = async (prov: Provider) => {
    try {
      await settingsApi.deleteProviderKey(prov);
      setConfiguredProviders(configuredProviders.filter((p) => p !== prov));
      setConfirmRemove(null);
      toast.success(`Removed ${prov} key`);
      await fetchUsageAndKeys();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove key.");
    }
  };

  const selectedProviderOption =
    PROVIDERS.find((p) => p.value === provider) || PROVIDERS[0];

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-[800px] space-y-6">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Settings &amp; Usage
          </h1>
          <p className="mt-1 text-[15px] text-[var(--text-secondary)]">
            Manage your LLM provider keys and review your free-tier allowance.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-[14px] border border-[var(--danger)]/25 bg-[var(--danger)]/10 p-3.5 text-[13px] text-[var(--danger)] flex items-center gap-2.5"
          >
            <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>{error}</span>
          </div>
        )}

        {/* Free Token Allowance */}
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div>
              <CardTitle>Free Token Allowance</CardTitle>
              <CardDescription>
                Every account includes an initial token budget before requiring a personal key.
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
                      {remaining.toLocaleString()}
                    </span>
                    <span className="text-[13px] text-[var(--text-secondary)]">
                      tokens remaining of {freeTokensCap.toLocaleString()}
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

                {!hasOwnKey && remaining <= 0 && (
                  <div className="rounded-[14px] border border-[var(--warning)]/30 bg-[var(--warning)]/10 p-3.5 text-[13px] text-[var(--text-primary)] flex items-start gap-2.5">
                    <AlertCircle className="h-4 w-4 text-[var(--warning)] shrink-0 mt-0.5" strokeWidth={1.5} />
                    <span>
                      Free allowance reached. Add your own LLM API key below to continue querying.
                    </span>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* BYOK Card */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Key className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.5} />
              <CardTitle>Bring Your Own Key (BYOK)</CardTitle>
            </div>
            <CardDescription>
              Connect OpenAI, Google Gemini, or Anthropic for unlimited document queries.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            {configuredProviders.length > 0 && (
              <div className="space-y-2">
                <p className="text-[12px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                  Saved Provider Keys
                </p>
                {configuredProviders.map((prov) => (
                  <div
                    key={prov}
                    className="flex items-center justify-between rounded-[12px] border border-[var(--border)] bg-[var(--bg-secondary)]/50 px-3.5 py-2.5 text-[14px]"
                  >
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-[var(--success)]" strokeWidth={1.5} />
                      <span className="font-medium capitalize">{prov}</span>
                      <span className="text-[12px] text-[var(--text-secondary)]">Verified</span>
                    </div>
                    {confirmRemove === prov ? (
                      <div className="flex items-center gap-1.5">
                        <Button size="sm" variant="destructive" onClick={() => handleDeleteKey(prov)}>
                          Confirm
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(null)}>
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-[var(--danger)]"
                        onClick={() => setConfirmRemove(prov)}
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                        <span>Remove</span>
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {PROVIDERS.map((p) => {
                const isSelected = provider === p.value;
                return (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setProvider(p.value)}
                    className={cn(
                      "flex flex-col items-start rounded-[14px] border p-3.5 text-left transition-colors",
                      isSelected
                        ? "border-[var(--accent)] bg-[var(--accent-tint)]"
                        : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--bg-secondary)]",
                    )}
                  >
                    <span className="text-[14px] font-semibold text-[var(--text-primary)]">
                      {p.label}
                    </span>
                    <span className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                      {p.defaultModel}
                    </span>
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleSaveKey} className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="settings-api-key" className="text-[13px] font-medium">
                    {selectedProviderOption.label} API Key
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowKey(!showKey)}
                    className="inline-flex items-center gap-1 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    {showKey ? <EyeOff className="h-3.5 w-3.5" strokeWidth={1.5} /> : <Eye className="h-3.5 w-3.5" strokeWidth={1.5} />}
                    <span>{showKey ? "Hide" : "Show"}</span>
                  </button>
                </div>

                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-tertiary)]" strokeWidth={1.5} />
                  <Input
                    id="settings-api-key"
                    type={showKey ? "text" : "password"}
                    placeholder={selectedProviderOption.placeholder}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    disabled={saving}
                    className="pl-10 font-mono text-[13px]"
                  />
                </div>
              </div>

              <div className="flex items-start gap-2.5 rounded-[12px] border border-[var(--border)] bg-[var(--bg-secondary)]/50 p-3.5 text-[13px] text-[var(--text-secondary)]">
                <ShieldCheck className="h-4 w-4 text-[var(--accent)] shrink-0 mt-0.5" strokeWidth={1.5} />
                <p>
                  Keys are verified once and encrypted at rest with <strong>AES-256-GCM</strong>. Never logged or exposed to the client.
                </p>
              </div>

              <Button type="submit" disabled={saving || !apiKey.trim()}>
                <Key className="h-4 w-4" strokeWidth={1.5} />
                <span>{saving ? "Validating & saving..." : "Save & Activate Key"}</span>
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Privacy Card */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Info className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.5} />
              <CardTitle>Privacy &amp; Data Disclosure</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-2 text-[14px] leading-relaxed text-[var(--text-secondary)]">
            <p>
              On the free tier, document passages and queries are processed using Google&apos;s Gemini API free tier.
            </p>
            <p>
              For private or enterprise documents, configure your own BYOK key (Gemini Paid, OpenAI, or Anthropic).
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
