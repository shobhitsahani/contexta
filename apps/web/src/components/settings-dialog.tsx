"use client";

import * as React from "react";
import { type Provider } from "@contexta/shared";
import { settingsApi, usageApi } from "@/lib/api";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Key, Lock, Eye, EyeOff, ShieldCheck, Trash2, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const PROVIDERS: Array<{
  value: Provider;
  label: string;
  model: string;
  placeholder: string;
}> = [
  { value: "gemini", label: "Google Gemini", model: "gemini-1.5-flash", placeholder: "AIzaSy..." },
  { value: "openai", label: "OpenAI", model: "gpt-4o-mini", placeholder: "sk-proj-..." },
  { value: "anthropic", label: "Anthropic", model: "claude-3-5-haiku-latest", placeholder: "sk-ant-..." },
];

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdated?: () => void;
}

export function SettingsDialog({ open, onOpenChange, onUpdated }: SettingsDialogProps) {
  const [usage, setUsage] = React.useState<{
    freeTokensUsed: number;
    freeTokensCap: number;
    freeTokensRemaining: number;
    hasOwnKey: boolean;
    keyRequired: boolean;
  } | null>(null);
  const [configuredProviders, setConfiguredProviders] = React.useState<Provider[]>([]);
  const [provider, setProvider] = React.useState<Provider>("gemini");
  const [apiKey, setApiKey] = React.useState("");
  const [showKey, setShowKey] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [confirmRemove, setConfirmRemove] = React.useState<Provider | null>(null);

  const loadData = React.useCallback(async () => {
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
      const list = await settingsApi.listProviderKeys();
      if (Array.isArray(list)) {
        setConfiguredProviders(list.map((i) => i.provider));
      }
    } catch {
      // ignore offline
    }
  }, []);

  React.useEffect(() => {
    if (open) loadData();
  }, [open, loadData]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKey.trim()) return;
    setSaving(true);
    try {
      await settingsApi.setProviderKey({ provider, apiKey: apiKey.trim() });
      setApiKey("");
      if (!configuredProviders.includes(provider)) {
        setConfiguredProviders((prev) => [...prev, provider]);
      }
      toast.success("API key verified and saved");
      await loadData();
      onUpdated?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not validate API key");
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (prov: Provider) => {
    try {
      await settingsApi.deleteProviderKey(prov);
      setConfiguredProviders((prev) => prev.filter((p) => p !== prov));
      setConfirmRemove(null);
      toast.success(`Removed ${prov} key`);
      await loadData();
      onUpdated?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove key");
    }
  };

  const freeCap = usage?.freeTokensCap ?? 50000;
  const freeUsed = usage?.freeTokensUsed ?? 0;
  const remaining = Math.max(0, freeCap - freeUsed);
  const approxQueriesLeft = Math.max(0, Math.round(remaining / 5000));
  const pct = Math.min(100, Math.round((freeUsed / freeCap) * 100));
  const selectedMeta = PROVIDERS.find((p) => p.value === provider) ?? PROVIDERS[0];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>API Keys &amp; Usage</DialogTitle>
          <DialogDescription>
            Use your free allowance or connect a personal LLM key for unlimited queries.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-5 space-y-5">
          {/* Free Allowance Meter */}
          <div className="rounded-[16px] border border-[var(--border)] bg-[var(--bg-secondary)]/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                Free Query Allowance
              </span>
              <Badge variant={usage?.hasOwnKey || configuredProviders.length > 0 ? "success" : "accent"}>
                {usage?.hasOwnKey || configuredProviders.length > 0 ? "BYOK Active" : `${approxQueriesLeft} queries left`}
              </Badge>
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-[24px] font-semibold tracking-tight text-[var(--text-primary)]">
                {remaining.toLocaleString()}
              </span>
              <span className="text-[12px] text-[var(--text-secondary)]">
                of {freeCap.toLocaleString()} tokens remaining
              </span>
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg)]">
              <div
                className={cn(
                  "h-full rounded-full transition-[width] duration-300 ease-apple",
                  pct > 90 ? "bg-[var(--danger)]" : pct > 75 ? "bg-[var(--warning)]" : "bg-[var(--accent)]",
                )}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          {/* Saved Keys */}
          {configuredProviders.length > 0 && (
            <div className="space-y-2">
              <p className="text-[12px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                Saved Keys
              </p>
              {configuredProviders.map((prov) => (
                <div
                  key={prov}
                  className="flex items-center justify-between rounded-[12px] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-2 text-[14px]">
                    <CheckCircle2 className="h-4 w-4 text-[var(--success)]" strokeWidth={1.5} />
                    <span className="font-medium capitalize">{prov}</span>
                  </div>
                  {confirmRemove === prov ? (
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        onClick={() => handleRemove(prov)}
                      >
                        Confirm
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirmRemove(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`Remove ${prov} key`}
                      onClick={() => setConfirmRemove(prov)}
                      className="text-[var(--danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>Remove</span>
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Add Key Form */}
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              {PROVIDERS.map((p) => {
                const active = provider === p.value;
                return (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setProvider(p.value)}
                    className={cn(
                      "rounded-[12px] border px-3 py-2.5 text-left transition-colors",
                      active
                        ? "border-[var(--accent)] bg-[var(--accent-tint)]"
                        : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--bg-secondary)]",
                    )}
                  >
                    <p className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                      {p.label.replace("Google ", "")}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                      {p.model}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="dialog-api-key" className="text-[13px] font-medium text-[var(--text-primary)]">
                  {selectedMeta.label} API Key
                </label>
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="inline-flex items-center gap-1 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  {showKey ? <EyeOff className="h-3.5 w-3.5" strokeWidth={1.5} /> : <Eye className="h-3.5 w-3.5" strokeWidth={1.5} />}
                  <span>{showKey ? "Hide" : "Show"}</span>
                </button>
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-tertiary)]" strokeWidth={1.5} />
                <Input
                  id="dialog-api-key"
                  type={showKey ? "text" : "password"}
                  placeholder={selectedMeta.placeholder}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  className="pl-10 font-mono text-[13px]"
                />
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-[12px] border border-[var(--border)] bg-[var(--bg-secondary)]/50 p-3 text-[12px] text-[var(--text-secondary)]">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--accent)] mt-0.5" strokeWidth={1.5} />
              <span>
                Encrypted at rest with AES-256-GCM. Keys are verified once, never logged, and never sent back to the browser.
              </span>
            </div>

            <Button type="submit" disabled={saving || !apiKey.trim()} className="w-full">
              <Key className="h-4 w-4" strokeWidth={1.5} />
              <span>{saving ? "Verifying & saving..." : "Save & Activate Key"}</span>
            </Button>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}
