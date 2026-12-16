"use client";

import * as React from "react";
import Link from "next/link";
import { DEFAULT_MODELS, type LlmKey, type LlmKeyRequest, type LlmProvider } from "@contexta/shared";
import { settingsApi } from "@/lib/api";
import { messageForError } from "@/lib/error-messages";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, Eye, EyeOff, Loader2, Lock, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface ProviderOption {
  value: LlmProvider;
  label: string;
  defaultModel: string;
  placeholder: string;
  help: string;
  helpHref: string;
}

const PROVIDERS: ProviderOption[] = [
  {
    value: "gemini",
    label: "Google Gemini",
    defaultModel: DEFAULT_MODELS.gemini,
    placeholder: "AIzaSy…",
    help: "Get a key at aistudio.google.com/apikey",
    helpHref: "https://aistudio.google.com/apikey",
  },
  {
    value: "openai",
    label: "OpenAI",
    defaultModel: DEFAULT_MODELS.openai,
    placeholder: "sk-proj-…",
    help: "Get a key at platform.openai.com/api-keys",
    helpHref: "https://platform.openai.com/api-keys",
  },
  {
    value: "anthropic",
    label: "Anthropic",
    defaultModel: DEFAULT_MODELS.anthropic,
    placeholder: "sk-ant-…",
    help: "Get a key at console.anthropic.com",
    helpHref: "https://console.anthropic.com",
  },
  {
    value: "openai_compatible",
    label: "OpenAI-compatible",
    defaultModel: "",
    placeholder: "sk-…",
    help: "Works with OpenRouter, Ollama, vLLM, LM Studio and similar endpoints.",
    helpHref: "https://openrouter.ai/keys",
  },
];

interface ApiKeyFormProps {
  onUpdated?: () => void;
  compact?: boolean;
  className?: string;
}

export function ApiKeyForm({ onUpdated, compact = false, className }: ApiKeyFormProps) {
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
  const [status, setStatus] = React.useState<
    { tone: "ok" | "error"; text: string } | null
  >(null);
  const [invalidField, setInvalidField] = React.useState<"baseUrl" | "model" | "apiKey" | null>(
    null,
  );

  const firstMissingField = (): "baseUrl" | "model" | "apiKey" | null => {
    if (provider === "openai_compatible" && !baseUrl.trim()) return "baseUrl";
    if (!model.trim()) return "model";
    if (!apiKey.trim()) return "apiKey";
    return null;
  };

  const focusField = (field: "baseUrl" | "model" | "apiKey") => {
    const id = field === "baseUrl" ? "api-key-base-url" : field === "model" ? "api-key-model" : "api-key-secret";
    document.getElementById(id)?.focus();
  };

  const isAuthError = (error: unknown) =>
    (error as { status?: number; code?: string })?.status === 401 ||
    (error as { code?: string })?.code === "UNAUTHORIZED";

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
      if (isAuthError(error)) setAuthRequired(true);
      // The form stays usable while the API is waking up.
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
    if (saving || testing) return;
    const body = buildRequest();
    if (!body) {
      const missing = firstMissingField();
      setInvalidField(missing);
      setStatus({ tone: "error", text: "Fill in the provider, model, and key first." });
      if (missing) focusField(missing);
      return;
    }
    setTesting(true);
    setStatus(null);
    try {
      await settingsApi.testLlmKey(body);
      setStatus({ tone: "ok", text: "Key works. Nothing was saved." });
    } catch (error) {
      if (!isAuthError(error)) setInvalidField("apiKey");
      setStatus({
        tone: "error",
        text: isAuthError(error)
          ? "Please sign in first to test your API key."
          : messageForError(error, "The key did not work."),
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || testing) return;
    const body = buildRequest();
    if (!body) {
      const missing = firstMissingField();
      setInvalidField(missing);
      setStatus({ tone: "error", text: "Fill in the provider, model, and key first." });
      if (missing) focusField(missing);
      return;
    }
    setSaving(true);
    setStatus(null);
    try {
      await settingsApi.setLlmKey(body);
      setApiKey("");
      setInvalidField(null);
      setStatus({ tone: "ok", text: "Key verified and saved." });
      toast.success("Your key is active");
      await load();
      onUpdated?.();
    } catch (error) {
      if (!isAuthError(error)) setInvalidField("apiKey");
      setStatus({
        tone: "error",
        text: isAuthError(error)
          ? "Please sign in first to save your API key."
          : messageForError(error, "Could not save the key."),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    try {
      await settingsApi.deleteLlmKey();
      setConfirmRemove(false);
      setApiKey("");
      setStatus({ tone: "ok", text: "Your key was removed." });
      await load();
      onUpdated?.();
    } catch (error) {
      setStatus({ tone: "error", text: messageForError(error, "Could not remove the key.") });
    }
  };

  return (
    <div className={cn("space-y-4", className)}>
      {authRequired && (
        <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)] p-3 text-[13px] text-[var(--text-muted)]">
          <p className="text-[var(--text)]">Sign in to save a key.</p>
          <p className="mt-1">
            Keys are encrypted per account.{" "}
            <Link href="/login" className="text-[var(--accent-text)] underline-offset-2 hover:underline">
              Sign in
            </Link>{" "}
            or{" "}
            <Link href="/signup" className="text-[var(--accent-text)] underline-offset-2 hover:underline">
              create an account
            </Link>
            .
          </p>
        </div>
      )}

      {keys.length > 0 && (
        <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--success)]" aria-hidden="true" />
            <span className="font-medium text-[var(--text)]">{selected.label}</span>
            <span className="text-[var(--text-muted)]">
              {keys[0]?.model} · ••••{keys[0]?.keyLast4}
            </span>
            <div className="ml-auto flex items-center gap-1">
              {confirmRemove ? (
                <>
                  <Button size="sm" variant="destructive" onClick={handleDelete}>
                    Confirm
                  </Button>
                  <Button size="sm" variant="quiet" autoFocus onClick={() => setConfirmRemove(false)}>
                    Cancel
                  </Button>
                </>
              ) : (
                <Button
                  size="sm"
                  variant="quiet"
                  className="text-[var(--danger)]"
                  onClick={() => setConfirmRemove(true)}
                  aria-label="Remove API key"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>
          <Badge variant="success" className="mt-2">
            Using your key
          </Badge>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-3.5">
        <div className="space-y-1.5">
          <label htmlFor="api-key-provider" className="text-[13px] font-medium text-[var(--text)]">
            Provider
          </label>
          <select
            id="api-key-provider"
            name="provider"
            value={provider}
            onChange={(event) => {
              const next = event.target.value as LlmProvider;
              setProvider(next);
              const nextModels = suggestions[next] ?? [];
              const option = PROVIDERS.find((item) => item.value === next);
              setModel(nextModels[0] ?? option?.defaultModel ?? "");
              setStatus(null);
            }}
            className="h-11 w-full rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] text-[var(--text)] focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            {PROVIDERS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        {provider === "openai_compatible" && (
          <div className="space-y-1.5">
            <label htmlFor="api-key-base-url" className="text-[13px] font-medium text-[var(--text)]">
              Base URL
            </label>
            <Input
              id="api-key-base-url"
              name="baseUrl"
              type="url"
              inputMode="url"
              spellCheck={false}
              aria-invalid={invalidField === "baseUrl"}
              aria-describedby={invalidField === "baseUrl" ? "api-key-status" : undefined}
              value={baseUrl}
              onChange={(event) => {
                setBaseUrl(event.target.value);
                if (invalidField === "baseUrl") setInvalidField(null);
              }}
              placeholder="https://api.example.com/v1"
              className="font-mono text-[13px]"
            />
            <p className="text-[12px] text-[var(--text-muted)]">
              Public HTTPS endpoint only. Localhost is allowed in development.
            </p>
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="api-key-model" className="text-[13px] font-medium text-[var(--text)]">
            Model
          </label>
          <Input
            id="api-key-model"
            name="model"
            spellCheck={false}
            aria-invalid={invalidField === "model"}
            aria-describedby={invalidField === "model" ? "api-key-status" : undefined}
            list="api-key-model-suggestions"
            value={model}
            onChange={(event) => {
              setModel(event.target.value);
              if (invalidField === "model") setInvalidField(null);
            }}
            placeholder={selected.defaultModel || "model-id"}
            className="font-mono text-[13px]"
          />
          <datalist id="api-key-model-suggestions">
            {models.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="api-key-secret" className="text-[13px] font-medium text-[var(--text)]">
              API key
            </label>
            <button
              type="button"
              aria-pressed={showKey}
              onClick={() => setShowKey((value) => !value)}
              className="ring-focus inline-flex min-h-[24px] items-center gap-1 rounded px-1 text-[12px] text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              {showKey ? (
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {showKey ? "Hide" : "Show"}
            </button>
          </div>
          <div className="relative">
            <Lock
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <Input
              id="api-key-secret"
              name="apiKey"
              spellCheck={false}
              aria-invalid={invalidField === "apiKey"}
              aria-describedby={invalidField === "apiKey" ? "api-key-status" : undefined}
              type={showKey ? "text" : "password"}
              placeholder={selected.placeholder}
              value={apiKey}
              onChange={(event) => {
                setApiKey(event.target.value);
                if (invalidField === "apiKey") setInvalidField(null);
              }}
              autoComplete="off"
              className="pl-9 font-mono text-[13px]"
            />
          </div>
          <p className="text-[12px] text-[var(--text-muted)]">
            <a
              href={selected.helpHref}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--accent-text)] underline-offset-2 hover:underline"
            >
              {selected.help}
            </a>
          </p>
        </div>

        {!compact && (
          <div className="flex items-start gap-2.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)] p-3 text-[12.5px] text-[var(--text-muted)]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
            <p>
              Your key is tested once, encrypted with AES-256-GCM, and never returned to the
              browser or written to logs.
            </p>
          </div>
        )}

        <p
          id="api-key-status"
          role="status"
          className={
            status
              ? cn(
                  "flex items-start gap-1.5 text-[12.5px]",
                  status.tone === "ok" ? "text-[var(--success)]" : "text-[var(--danger)]",
                )
              : "sr-only"
          }
        >
          {status?.tone === "ok" && <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
          <span>{status?.text ?? ""}</span>
        </p>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button type="submit" aria-disabled={saving || testing}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            {saving ? "Saving…" : "Save"}
          </Button>
          <Button
            type="button"
            variant="outline"
            aria-disabled={saving || testing}
            onClick={handleTest}
          >
            {testing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            {testing ? "Testing…" : "Test"}
          </Button>
        </div>
      </form>
    </div>
  );
}
