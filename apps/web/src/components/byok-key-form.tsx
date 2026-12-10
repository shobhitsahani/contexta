"use client";

import * as React from "react";
import Link from "next/link";
import { type LlmKey, type LlmKeyRequest, type LlmProvider } from "@contexta/shared";
import { settingsApi } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Key,
  Lock,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface ProviderOption {
  value: LlmProvider;
  label: string;
  defaultModel: string;
  placeholder: string;
  help: string;
}

const PROVIDERS: ProviderOption[] = [
  {
    value: "gemini",
    label: "Google Gemini",
    defaultModel: "gemini-2.5-flash",
    placeholder: "AIzaSy...",
    help: "Get a key at aistudio.google.com/apikey",
  },
  {
    value: "openai",
    label: "OpenAI",
    defaultModel: "gpt-4.1-mini",
    placeholder: "sk-proj-...",
    help: "Get a key at platform.openai.com/api-keys",
  },
  {
    value: "anthropic",
    label: "Anthropic",
    defaultModel: "claude-sonnet-4-5",
    placeholder: "sk-ant-...",
    help: "Get a key at console.anthropic.com",
  },
  {
    value: "openai_compatible",
    label: "OpenAI-compatible",
    defaultModel: "",
    placeholder: "sk-...",
    help: "OpenRouter, Ollama, vLLM, LM Studio and similar endpoints",
  },
];

interface ByokKeyFormProps {
  onUpdated?: () => void;
  className?: string;
}

/**
 * Phase 5/10 BYOK form: one active key per user, any supported provider,
 * optional custom base URL, model suggestions, and a non-saving Test action.
 */
export function ByokKeyForm({ onUpdated, className }: ByokKeyFormProps) {
  const [keys, setKeys] = React.useState<LlmKey[]>([]);
  const [suggestions, setSuggestions] = React.useState<Record<string, string[]>>({});
  const [provider, setProvider] = React.useState<LlmProvider>("gemini");
  const [model, setModel] = React.useState(PROVIDERS[0]?.defaultModel ?? "");
  const [baseUrl, setBaseUrl] = React.useState("");
  const [apiKey, setApiKey] = React.useState("");
  const [showKey, setShowKey] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [confirmRemove, setConfirmRemove] = React.useState(false);
  const [authRequired, setAuthRequired] = React.useState(false);

  const isAuthError = (error: unknown): boolean => {
    const err = error as { status?: number; code?: string; message?: string } | null;
    return (
      err?.status === 401 ||
      err?.code === "UNAUTHORIZED" ||
      (typeof err?.message === "string" &&
        err.message.toLowerCase().includes("authentication required"))
    );
  };

  const load = React.useCallback(async () => {
    try {
      const res = await settingsApi.getLlmKey();
      setAuthRequired(false);
      setKeys(res.keys);
      setSuggestions(res.suggestions ?? {});
      const active = res.keys[0];
      if (active) {
        setProvider(active.provider);
        setModel(active.model);
        setBaseUrl(active.baseUrl ?? "");
      }
    } catch (error) {
      if (isAuthError(error)) {
        setAuthRequired(true);
      }
      // Settings stay usable while the API is waking up.
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const selected = PROVIDERS.find((option) => option.value === provider) ?? PROVIDERS[0]!;
  const models = suggestions[provider] ?? [];

  const buildRequest = (): LlmKeyRequest | null => {
    if (!apiKey.trim() || !model.trim()) return null;
    if (provider === "openai_compatible" && !baseUrl.trim()) return null;
    return {
      provider,
      model: model.trim(),
      apiKey: apiKey.trim(),
      ...(provider === "openai_compatible" ? { baseUrl: baseUrl.trim() } : {}),
    };
  };

  const handleTest = async () => {
    const body = buildRequest();
    if (!body) {
      toast.error("Fill in the provider, model, and key first.");
      return;
    }
    setTesting(true);
    try {
      await settingsApi.testLlmKey(body);
      toast.success("Key works. Nothing was saved.");
    } catch (error) {
      if (isAuthError(error)) {
        setAuthRequired(true);
        toast.error("Please sign in first to test your API key.");
      } else {
        toast.error(error instanceof Error ? error.message : "The key did not work.");
      }
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    const body = buildRequest();
    if (!body) {
      toast.error("Fill in the provider, model, and key first.");
      return;
    }
    setSaving(true);
    try {
      await settingsApi.setLlmKey(body);
      setApiKey("");
      toast.success("Key verified and activated");
      await load();
      onUpdated?.();
    } catch (error) {
      if (isAuthError(error)) {
        setAuthRequired(true);
        toast.error("Please sign in first to save your API key.");
      } else {
        toast.error(error instanceof Error ? error.message : "Could not save the key.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    try {
      await settingsApi.deleteLlmKey();
      setConfirmRemove(false);
      setApiKey("");
      toast.success("Personal key removed");
      await load();
      onUpdated?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not remove the key.");
    }
  };

  return (
    <div className={cn("space-y-5", className)}>
      {authRequired && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-[14px] border border-[var(--warning)]/35 bg-[var(--warning)]/10 p-4 text-[13px]"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" strokeWidth={1.5} />
            <div className="space-y-1">
              <p className="font-semibold text-[var(--text-primary)]">
                Sign in required to save API keys
              </p>
              <p className="text-[var(--text-secondary)]">
                Keys are encrypted per user account on the server. Sign in or create an account to test and activate your personal key.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pl-6">
            <Link href="/login">
              <Button type="button" size="sm">
                Sign in
              </Button>
            </Link>
            <Link href="/signup">
              <Button type="button" size="sm" variant="outline">
                Create account
              </Button>
            </Link>
          </div>
        </div>
      )}

      {keys.length > 0 && (
        <div className="space-y-2">
          <p className="text-[12px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
            Active key
          </p>
          {keys.map((key) => (
            <div
              key={`${key.provider}-${key.createdAt}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[var(--border)] bg-[var(--bg-secondary)]/50 px-3.5 py-2.5 text-[14px]"
            >
              <div className="flex min-w-0 items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--success)]" strokeWidth={1.5} />
                <span className="font-medium capitalize">{key.provider.replace("_", " ")}</span>
                <span className="truncate text-[12px] text-[var(--text-secondary)]">
                  {key.model} · ••••{key.keyLast4}
                </span>
              </div>
              {confirmRemove ? (
                <div className="flex items-center gap-1.5">
                  <Button size="sm" variant="destructive" onClick={handleDelete}>
                    Confirm
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(false)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-[var(--danger)]"
                  onClick={() => setConfirmRemove(true)}
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>Remove</span>
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {PROVIDERS.map((option) => {
          const isSelected = provider === option.value;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => {
                setProvider(option.value);
                const nextModels = suggestions[option.value] ?? [];
                setModel(nextModels[0] ?? option.defaultModel);
              }}
              aria-pressed={isSelected}
              className={cn(
                "flex flex-col items-start rounded-[14px] border p-3.5 text-left transition-colors",
                isSelected
                  ? "border-[var(--accent)] bg-[var(--accent-tint)]"
                  : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--bg-secondary)]",
              )}
            >
              <span className="text-[14px] font-semibold text-[var(--text-primary)]">
                {option.label}
              </span>
              <span className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                {option.defaultModel || "Custom endpoint"}
              </span>
            </button>
          );
        })}
      </div>

      <form onSubmit={handleSave} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="byok-model" className="text-[13px] font-medium">
            Model
          </label>
          <Input
            id="byok-model"
            list="byok-model-suggestions"
            value={model}
            onChange={(event) => setModel(event.target.value)}
            placeholder={selected.defaultModel || "model-id"}
            disabled={saving}
            className="font-mono text-[13px]"
          />
          <datalist id="byok-model-suggestions">
            {models.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <p className="text-[12px] text-[var(--text-secondary)]">
            Suggestions come from the app; any model id the provider supports can be typed.
          </p>
        </div>

        {provider === "openai_compatible" && (
          <div className="space-y-1.5">
            <label htmlFor="byok-base-url" className="text-[13px] font-medium">
              Base URL
            </label>
            <Input
              id="byok-base-url"
              type="url"
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
              placeholder="https://api.example.com/v1"
              disabled={saving}
              className="font-mono text-[13px]"
            />
            <p className="text-[12px] text-[var(--text-secondary)]">
              Public HTTPS endpoint only. Localhost is allowed in development.
            </p>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="byok-api-key" className="text-[13px] font-medium">
              {selected.label} API key
            </label>
            <button
              type="button"
              onClick={() => setShowKey((value) => !value)}
              className="inline-flex items-center gap-1 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {showKey ? (
                <EyeOff className="h-3.5 w-3.5" strokeWidth={1.5} />
              ) : (
                <Eye className="h-3.5 w-3.5" strokeWidth={1.5} />
              )}
              <span>{showKey ? "Hide" : "Show"}</span>
            </button>
          </div>
          <div className="relative">
            <Lock
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-tertiary)]"
              strokeWidth={1.5}
            />
            <Input
              id="byok-api-key"
              type={showKey ? "text" : "password"}
              placeholder={selected.placeholder}
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              autoComplete="off"
              disabled={saving}
              className="pl-10 font-mono text-[13px]"
            />
          </div>
          <p className="text-[12px] text-[var(--text-secondary)]">{selected.help}</p>
        </div>

        <div className="flex items-start gap-2.5 rounded-[12px] border border-[var(--border)] bg-[var(--bg-secondary)]/50 p-3.5 text-[13px] text-[var(--text-secondary)]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={1.5} />
          <p>
            The key is tested once, encrypted with AES-256-GCM, and never returned to the browser
            or written to logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={saving || testing || !apiKey.trim() || !model.trim()}>
            <Key className="h-4 w-4" strokeWidth={1.5} />
            <span>{saving ? "Saving..." : "Save and activate"}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={saving || testing || !apiKey.trim() || !model.trim()}
            onClick={handleTest}
          >
            {testing ? "Testing..." : "Test key"}
          </Button>
          {keys.length > 0 && (
            <Badge variant="success" className="ml-auto">
              Using your key
            </Badge>
          )}
        </div>
      </form>
    </div>
  );
}
