"use client";

import * as React from "react";
import { LIMITS, type WebSearchUsage } from "@contexta/shared";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { webSearchApi } from "@/lib/api";
import { messageForError } from "@/lib/error-messages";
import { cn } from "@/lib/utils";

export function WebSearchPanel() {
  const [usage, setUsage] = React.useState<WebSearchUsage | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [apiKey, setApiKey] = React.useState("");
  const [showKey, setShowKey] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [removing, setRemoving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const loadUsage = React.useCallback(async () => {
    try {
      const next = await webSearchApi.getUsage();
      setUsage(next);
    } catch {
      // Leave previous state if offline.
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadUsage();
    const onChange = () => void loadUsage();
    window.addEventListener("contexta:web-usage-changed", onChange);
    return () => window.removeEventListener("contexta:web-usage-changed", onChange);
  }, [loadUsage]);

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = apiKey.trim();
    if (trimmed.length < 8) {
      setError("Paste a valid Tavily API key (at least 8 characters).");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await webSearchApi.setKey(trimmed);
      setApiKey("");
      toast.success("Tavily key saved. Seamless web search is ready.");
      window.dispatchEvent(new Event("contexta:web-usage-changed"));
      await loadUsage();
    } catch (err) {
      setError(messageForError(err, "Could not save Tavily API key."));
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    setRemoving(true);
    setError(null);
    try {
      await webSearchApi.deleteKey();
      toast.success("Tavily key removed.");
      window.dispatchEvent(new Event("contexta:web-usage-changed"));
      await loadUsage();
    } catch (err) {
      setError(messageForError(err, "Could not remove Tavily API key."));
    } finally {
      setRemoving(false);
    }
  };

  const cap = usage?.freeSearchesCap ?? LIMITS.FREE_WEB_SEARCHES_PER_USER;
  const remaining = usage?.freeSearchesRemaining ?? cap;
  const used = usage?.freeSearchesUsed ?? 0;
  const hasOwnKey = Boolean(usage?.hasOwnTavilyKey);
  const exhausted = !hasOwnKey && remaining <= 0;
  const pct = Math.min(100, Math.round((used / Math.max(1, cap)) * 100));

  return (
    <div className="flex min-h-0 flex-1 flex-col px-3 py-3">
      <div className="flex items-center justify-between pb-2.5">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 text-[var(--accent-text)]" strokeWidth={1.75} aria-hidden="true" />
          <h2 className="text-[15px] font-semibold text-[var(--text)]">Web Search</h2>
        </div>
      </div>

      <div className="space-y-3 overflow-y-auto pr-0.5">
        <div
          className={cn(
            "rounded-[12px] border p-3",
            exhausted
              ? "border-[var(--danger)]/40 bg-[var(--danger-soft)]"
              : "border-[var(--border)] bg-[var(--surface)]",
          )}
        >
          {loading ? (
            <div className="flex items-center gap-2 text-[12.5px] text-[var(--text-muted)]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              <span>Checking web search allowance…</span>
            </div>
          ) : hasOwnKey ? (
            <div className="space-y-1">
              <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--text)]">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" aria-hidden="true" />
                Using your Tavily key
              </p>
              <p className="text-[11.5px] text-[var(--text-muted)]">
                Unlimited web searches with your own Tavily account.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-[12.5px]">
                <span className="flex items-center gap-1.5 font-medium text-[var(--text)]">
                  {exhausted && (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[var(--danger)]" aria-hidden="true" />
                  )}
                  {remaining} of {cap} free searches left
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg)]">
                <div
                  className={cn(
                    "h-full rounded-full transition-all",
                    exhausted ? "bg-[var(--danger)]" : "bg-[var(--accent)]",
                  )}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <p className="text-[11.5px] leading-relaxed text-[var(--text-muted)]">
                {exhausted
                  ? `You’ve reached the ${cap} free web search limit. Add your Tavily API key below for more searches.`
                  : "Includes up to 10 free web searches. Add your Tavily key anytime for unlimited searches."}
              </p>
            </div>
          )}
        </div>

        <form onSubmit={(e) => void handleSave(e)} className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="tavily-api-key" className="flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--text)]">
              <KeyRound className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
              Tavily API Key
            </label>
            <a
              href="https://app.tavily.com/home"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-text)] hover:underline"
            >
              Get key
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>

          <div className="relative">
            <input
              id="tavily-api-key"
              type={showKey ? "text" : "password"}
              value={apiKey}
              onChange={(e) => {
                setApiKey(e.target.value);
                if (error) setError(null);
              }}
              placeholder={hasOwnKey ? "Replace saved tvly-... key" : "tvly-..."}
              autoComplete="off"
              className="ring-focus h-8 w-full rounded-[8px] border border-[var(--border)] bg-[var(--bg)] pl-2.5 pr-8 text-[12.5px] text-[var(--text)] placeholder:text-[var(--text-muted)]"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              aria-label={showKey ? "Hide API key" : "Show API key"}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              {showKey ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
            </button>
          </div>

          {error && (
            <p role="alert" className="text-[11.5px] text-[var(--danger)]">
              {error}
            </p>
          )}

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={saving || !apiKey.trim()}
              className="ring-focus inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-3 text-[12.5px] font-medium text-white transition-colors hover:bg-[var(--accent-strong)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              <span>{hasOwnKey ? "Update key" : "Save key"}</span>
            </button>

            {hasOwnKey && (
              <button
                type="button"
                onClick={() => void handleRemove()}
                disabled={removing}
                title="Remove saved Tavily key"
                aria-label="Remove saved Tavily key"
                className="ring-focus inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] transition-colors hover:text-[var(--danger)] disabled:opacity-50"
              >
                {removing ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
