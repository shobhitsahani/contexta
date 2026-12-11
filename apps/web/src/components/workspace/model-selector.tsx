"use client";

import * as React from "react";
import { LlmKeyRequestSchema, type LlmKey } from "@contexta/shared";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Search,
  Settings,
} from "lucide-react";
import { toast } from "sonner";
import { settingsApi } from "@/lib/api";
import { messageForError } from "@/lib/error-messages";
import { cn } from "@/lib/utils";
import { ProviderLogo } from "@/components/landing/provider-marquee";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  MODEL_PROVIDERS,
  findProviderById,
  type ModelProviderEntry,
} from "./model-catalog";

export interface ModelSelectorProps {
  selectedProviderId: string;
  selectedModel: string;
  savedKeys: LlmKey[];
  suggestions?: Record<string, string[]>;
  onSelectModel: (provider: ModelProviderEntry, model: string) => void;
  onKeysChanged?: () => void;
}

interface ProviderKeyModalProps {
  provider: ModelProviderEntry | null;
  initialModel?: string;
  savedKeys: LlmKey[];
  suggestions?: Record<string, string[]>;
  onClose: () => void;
  onSaved: (provider: ModelProviderEntry, model: string) => void;
}

function SetProviderKeyModal({
  provider,
  initialModel,
  savedKeys,
  suggestions,
  onClose,
  onSaved,
}: ProviderKeyModalProps) {
  const [model, setModel] = React.useState("");
  const [baseUrl, setBaseUrl] = React.useState("");
  const [apiKey, setApiKey] = React.useState("");
  const [showKey, setShowKey] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [revoking, setRevoking] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const matchingSavedKey = React.useMemo(() => {
    if (!provider) return null;
    return savedKeys.find((k) => {
      if (k.provider !== provider.llmProvider) return false;
      if (provider.llmProvider === "openai_compatible" && provider.defaultBaseUrl) {
        return !k.baseUrl || k.baseUrl.startsWith(provider.defaultBaseUrl.replace(/\/v1$/, ""));
      }
      return true;
    }) ?? null;
  }, [provider, savedKeys]);

  React.useEffect(() => {
    if (!provider) return;
    setModel(matchingSavedKey?.model || initialModel || provider.models[0] || "");
    setBaseUrl(matchingSavedKey?.baseUrl || provider.defaultBaseUrl || "");
    setApiKey("");
    setShowKey(false);
    setError(null);
  }, [provider, initialModel, matchingSavedKey]);

  const modelChoices = React.useMemo(() => {
    if (!provider) return [];
    const fromApi = suggestions?.[provider.llmProvider] ?? [];
    return Array.from(new Set([...provider.models, ...fromApi]));
  }, [provider, suggestions]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!provider || saving) return;

    const payload = {
      provider: provider.llmProvider,
      model: model.trim(),
      apiKey: apiKey.trim(),
      baseUrl:
        provider.llmProvider === "openai_compatible"
          ? baseUrl.trim() || provider.defaultBaseUrl
          : undefined,
    };

    const parsed = LlmKeyRequestSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a valid model and API key.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await settingsApi.setLlmKey(parsed.data);
      window.dispatchEvent(new Event("contexta:usage-changed"));
      toast.success(`${provider.name} key saved`);
      onSaved(provider, parsed.data.model);
      onClose();
    } catch (err) {
      setError(messageForError(err, `Could not save ${provider.name} API key.`));
    } finally {
      setSaving(false);
    }
  };

  const handleRevoke = async () => {
    if (!provider || revoking) return;
    setRevoking(true);
    setError(null);
    try {
      await settingsApi.deleteLlmKey();
      window.dispatchEvent(new Event("contexta:usage-changed"));
      toast.success("API key revoked");
      onClose();
    } catch (err) {
      setError(messageForError(err, "Could not revoke API key."));
    } finally {
      setRevoking(false);
    }
  };

  return (
    <Dialog open={Boolean(provider)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-[460px] rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
        <DialogHeader>
          <div className="flex items-center gap-2.5">
            {provider && (
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)]">
                <span className="h-4 w-4">
                  <ProviderLogo id={provider.id} />
                </span>
              </span>
            )}
            <DialogTitle className="text-[17px] font-semibold">
              Set API Key for {provider?.name}
            </DialogTitle>
          </div>
          <DialogDescription className="text-[12.5px]">
            {matchingSavedKey ? (
              <span className="text-emerald-400">
                Active key ending in ••••{matchingSavedKey.keyLast4}
              </span>
            ) : (
              <span>Your key is encrypted at rest (AES-256-GCM) and never returned.</span>
            )}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {provider?.llmProvider === "openai_compatible" && (
            <div>
              <label
                htmlFor="provider-key-baseurl"
                className="mb-1.5 block text-[12.5px] font-medium text-[var(--text)]"
              >
                Endpoint Base URL
              </label>
              <input
                id="provider-key-baseurl"
                type="url"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder={provider.defaultBaseUrl ?? "https://api.example.com/v1"}
                className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-[13.5px] text-[var(--text)] outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--focus-ring)]"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="provider-key-model"
              className="mb-1.5 block text-[12.5px] font-medium text-[var(--text)]"
            >
              Default Model
            </label>
            <input
              id="provider-key-model"
              type="text"
              list="provider-model-suggestions"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="Select or type model ID"
              className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-[13px] text-[var(--text)] outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--focus-ring)]"
            />
            <datalist id="provider-model-suggestions">
              {modelChoices.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="provider-key-secret"
                className="text-[12.5px] font-medium text-[var(--text)]"
              >
                {provider?.name} API Key
              </label>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                [BYOK]
              </span>
            </div>
            <div className="relative">
              <input
                id="provider-key-secret"
                type={showKey ? "text" : "password"}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={`Enter value for ${provider?.name ?? ""} API Key`}
                autoComplete="off"
                className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pl-3 pr-10 text-[13.5px] text-[var(--text)] outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--focus-ring)]"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? "Hide API key" : "Show API key"}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {provider?.helpHref && (
              <p className="mt-2 text-[12px] text-[var(--text-muted)]">
                Get your {provider.name} API key from the provider dashboard:{" "}
                <a
                  href={provider.helpHref}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-0.5 text-[var(--accent-text)] underline underline-offset-2"
                >
                  Click here
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </p>
            )}
          </div>

          {error && (
            <p role="alert" className="text-[12.5px] text-[var(--danger-text)]">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            {savedKeys.length > 0 && (
              <button
                type="button"
                onClick={() => void handleRevoke()}
                disabled={revoking || saving}
                className="ring-focus inline-flex h-9 items-center justify-center rounded-lg bg-red-600 px-4 text-[13px] font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-50"
              >
                {revoking ? "Revoking…" : "Revoke"}
              </button>
            )}
            <button
              type="submit"
              disabled={saving || revoking}
              className="ring-focus inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-[13px] font-medium text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              <span>Submit</span>
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ModelSelector({
  selectedProviderId,
  selectedModel,
  savedKeys,
  suggestions,
  onSelectModel,
  onKeysChanged,
}: ModelSelectorProps) {
  const [open, setOpen] = React.useState(false);
  const [hoveredProviderId, setHoveredProviderId] = React.useState<string>(
    selectedProviderId || "google",
  );
  const [providerQuery, setProviderQuery] = React.useState("");
  const [modelQuery, setModelQuery] = React.useState("");
  const [mobileShowModels, setMobileShowModels] = React.useState(false);
  const [keyModalProvider, setKeyModalProvider] = React.useState<ModelProviderEntry | null>(
    null,
  );

  const rootRef = React.useRef<HTMLDivElement>(null);
  const searchInputRef = React.useRef<HTMLInputElement>(null);

  const activeProvider = findProviderById(selectedProviderId);
  const flyoutProvider = findProviderById(hoveredProviderId);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.shiftKey && e.key.toLowerCase() === "m") {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === "Escape" && open) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    setHoveredProviderId(selectedProviderId || "google");
    setProviderQuery("");
    setModelQuery("");
    setMobileShowModels(false);
    const t = window.setTimeout(() => searchInputRef.current?.focus(), 16);
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open, selectedProviderId]);

  const hasSavedKeyFor = React.useCallback(
    (provider: ModelProviderEntry) =>
      savedKeys.some((k) => {
        if (k.provider !== provider.llmProvider) return false;
        if (provider.llmProvider === "openai_compatible" && provider.defaultBaseUrl) {
          return !k.baseUrl || k.baseUrl.startsWith(provider.defaultBaseUrl.replace(/\/v1$/, ""));
        }
        return true;
      }),
    [savedKeys],
  );

  const modelsForProvider = React.useCallback(
    (provider: ModelProviderEntry) => {
      const apiSuggestions = suggestions?.[provider.llmProvider] ?? [];
      const savedModel = savedKeys.find((k) => k.provider === provider.llmProvider)?.model;
      return Array.from(
        new Set([...(savedModel ? [savedModel] : []), ...provider.models, ...apiSuggestions]),
      );
    },
    [savedKeys, suggestions],
  );

  const filteredProviders = React.useMemo(() => {
    const q = providerQuery.trim().toLowerCase();
    if (!q) return MODEL_PROVIDERS;
    return MODEL_PROVIDERS.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        modelsForProvider(p).some((m) => m.toLowerCase().includes(q)),
    );
  }, [providerQuery, modelsForProvider]);

  const flyoutModels = React.useMemo(() => {
    const q = modelQuery.trim().toLowerCase();
    const list = modelsForProvider(flyoutProvider);
    if (!q) return list;
    return list.filter((m) => m.toLowerCase().includes(q));
  }, [flyoutProvider, modelQuery, modelsForProvider]);

  return (
    <>
      <div ref={rootRef} className="relative">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-haspopup="listbox"
          title="Select a model (Ctrl+Shift+M)"
          className={cn(
            "ring-focus inline-flex h-8 shrink-0 items-center gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[13px] font-medium text-[var(--text)] transition-[background-color,border-color,transform] duration-150 hover:border-[var(--accent)]/50 hover:bg-[var(--surface-2)] enabled:active:scale-[0.98]",
            open && "border-[var(--accent)]/60 bg-[var(--surface-2)]",
          )}
        >
          <span className="h-3.5 w-3.5 shrink-0 text-[var(--text)]" aria-hidden="true">
            <ProviderLogo id={activeProvider.id} />
          </span>
          <span className="max-w-[160px] truncate">{selectedModel}</span>
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 text-[var(--text-muted)] transition-transform duration-150",
              open && "rotate-180",
            )}
            aria-hidden="true"
          />
        </button>

        {open && (
          <div
            role="dialog"
            aria-label="Model selector"
            className="animate-fade-in absolute left-0 top-[calc(100%+6px)] z-50 flex items-start gap-1.5"
          >
            {/* Left Provider Column (LibreChat model.mp4) */}
            <div
              className={cn(
                "w-[272px] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-menu",
                mobileShowModels && "hidden sm:block",
              )}
            >
              <div className="flex items-center gap-2 border-b border-[var(--border)] px-3 py-2.5">
                <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={providerQuery}
                  onChange={(e) => setProviderQuery(e.target.value)}
                  placeholder="Select a model (Ctrl+Shift+M)"
                  aria-label="Search providers or models"
                  className="w-full bg-transparent text-[12.5px] text-[var(--text)] outline-none placeholder:text-[var(--text-muted)]"
                />
              </div>

              <div className="max-h-[410px] overflow-y-auto p-1.5">
                {filteredProviders.length === 0 ? (
                  <p className="px-3 py-6 text-center text-[12px] text-[var(--text-muted)]">
                    No matching providers
                  </p>
                ) : (
                  filteredProviders.map((provider) => {
                    const isFlyout = flyoutProvider.id === provider.id;
                    const keyActive = hasSavedKeyFor(provider);

                    return (
                      <div
                        key={provider.id}
                        onMouseEnter={() => {
                          setHoveredProviderId(provider.id);
                          setModelQuery("");
                        }}
                        className={cn(
                          "group/row flex items-center justify-between rounded-lg px-2.5 py-2 text-[13px] transition-colors",
                          isFlyout
                            ? "bg-[var(--surface-2)] text-[var(--text)]"
                            : "text-[var(--text)] hover:bg-[var(--surface-2)]",
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setHoveredProviderId(provider.id);
                            setModelQuery("");
                            setMobileShowModels(true);
                          }}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          <span className="h-4 w-4 shrink-0 text-[var(--text)]" aria-hidden="true">
                            <ProviderLogo id={provider.id} />
                          </span>
                          <span className="truncate font-medium">{provider.name}</span>
                          {keyActive && (
                            <span
                              title="BYOK key active"
                              className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400"
                            />
                          )}
                        </button>

                        <div className="flex shrink-0 items-center gap-1 pl-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpen(false);
                              setKeyModalProvider(provider);
                            }}
                            title="Set API Key"
                            aria-label={`Set API Key for ${provider.name}`}
                            className={cn(
                              "ring-focus relative inline-flex h-6 w-6 items-center justify-center rounded-md transition-opacity hover:bg-[var(--border)]/60 hover:text-[var(--text)]",
                              keyActive
                                ? "text-emerald-400 opacity-100"
                                : "text-[var(--text-muted)] opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100",
                              isFlyout && "opacity-100",
                            )}
                          >
                            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpen(false);
                              setKeyModalProvider(provider);
                            }}
                            title="Provider settings"
                            aria-label={`Configure ${provider.name}`}
                            className={cn(
                              "ring-focus inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] transition-opacity hover:bg-[var(--border)]/60 hover:text-[var(--text)]",
                              isFlyout
                                ? "opacity-100"
                                : "opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100",
                            )}
                          >
                            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>

                          <ChevronRight
                            className="h-3.5 w-3.5 text-[var(--text-muted)]"
                            aria-hidden="true"
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right Flyout Models Submenu (LibreChat model.mp4) */}
            <div
              className={cn(
                "w-[292px] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-menu",
                !mobileShowModels && "hidden sm:block",
              )}
            >
              <div className="flex items-center gap-2 border-b border-[var(--border)] px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => setMobileShowModels(false)}
                  aria-label="Back to providers"
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--surface-2)] sm:hidden"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                <input
                  type="text"
                  value={modelQuery}
                  onChange={(e) => setModelQuery(e.target.value)}
                  placeholder={`Search ${flyoutProvider.name} models...`}
                  aria-label={`Search ${flyoutProvider.name} models`}
                  className="w-full bg-transparent text-[12.5px] text-[var(--text)] outline-none placeholder:text-[var(--text-muted)]"
                />
              </div>

              <div className="max-h-[410px] overflow-y-auto p-1.5" role="listbox">
                {flyoutModels.length === 0 ? (
                  <p className="px-3 py-6 text-center text-[12px] text-[var(--text-muted)]">
                    No models match &ldquo;{modelQuery}&rdquo;
                  </p>
                ) : (
                  flyoutModels.map((modelName) => {
                    const isSelected =
                      selectedProviderId === flyoutProvider.id && selectedModel === modelName;

                    return (
                      <button
                        key={modelName}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => {
                          onSelectModel(flyoutProvider, modelName);
                          setOpen(false);
                        }}
                        className={cn(
                          "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors",
                          isSelected
                            ? "bg-[var(--accent-soft)] text-[var(--text)]"
                            : "text-[var(--text)] hover:bg-[var(--surface-2)]",
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <span className="h-4 w-4 shrink-0 opacity-85" aria-hidden="true">
                            <ProviderLogo id={flyoutProvider.id} />
                          </span>
                          <span className="truncate">{modelName}</span>
                        </span>
                        {isSelected && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <SetProviderKeyModal
        provider={keyModalProvider}
        initialModel={
          keyModalProvider?.id === selectedProviderId ? selectedModel : keyModalProvider?.models[0]
        }
        savedKeys={savedKeys}
        suggestions={suggestions}
        onClose={() => setKeyModalProvider(null)}
        onSaved={(savedProvider, savedModel) => {
          onSelectModel(savedProvider, savedModel);
          onKeysChanged?.();
        }}
      />
    </>
  );
}
