"use client";

import * as React from "react";
import {
  AlertCircle,
  ArrowUp,
  AudioLines,
  Check,
  FileText,
  Globe,
  Loader2,
  Mic,
  NotebookPen,
  Plus,
  RotateCcw,
  ScrollText,
  Square,
  X,
} from "lucide-react";
import { DEFAULT_MODELS } from "@contexta/shared";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { usePreferences } from "@/lib/preferences";
import {
  INSERT_PROMPT_EVENT,
  PENDING_PROMPT_KEY,
  extractPromptVariables,
  useSavedPrompts,
  useSavedSkills,
} from "@/lib/prompts-skills";
import { PromptVariableDialog } from "@/components/dialogs/prompt-skill-dialogs";
import { voiceApi } from "@/lib/api";
import {
  startAssemblyAIVoiceStream,
  type VoiceStreamSession,
} from "@/lib/voice-stream";
import { useUi } from "@/components/ui-context";

export interface PendingFile {
  id: string;
  name: string;
  size: number;
  status: "reading" | "ready" | "failed";
  error?: string | null;
}

interface ComposerProps {
  onSend: (content: string) => void;
  onStop: () => void;
  onFilesSelected: (files: File[]) => void;
  onRetryFile: (id: string) => void;
  onRemoveFile: (id: string) => void;
  files: PendingFile[];
  streaming: boolean;
  disabled?: boolean;
  blockedReason?: string | null;
  hasReadyDocument: boolean;
  canAttach?: boolean;
  placeholder?: string;
  modelLabel?: string;
  onOpenModelSettings?: () => void;
  webSearchEnabled?: boolean;
  onToggleWebSearch?: () => void;
}

export function Composer({
  onSend,
  onStop,
  onFilesSelected,
  onRetryFile,
  onRemoveFile,
  files,
  streaming,
  disabled = false,
  blockedReason,
  hasReadyDocument,
  canAttach = true,
  placeholder = "Message Contexta",
  modelLabel = DEFAULT_MODELS.gemini,
  webSearchEnabled = false,
  onToggleWebSearch,
}: ComposerProps) {
  const { preferences } = usePreferences();
  const { openSettings } = useUi();
  const { prompts } = useSavedPrompts();
  const { skills } = useSavedSkills();
  const [value, setValue] = React.useState("");
  const [slashIndex, setSlashIndex] = React.useState(0);
  const [slashDismissed, setSlashDismissed] = React.useState(false);
  const [pendingVarTemplate, setPendingVarTemplate] = React.useState<{
    title: string;
    prompt: string;
  } | null>(null);
  const [listening, setListening] = React.useState(false);
  const [voiceConnecting, setVoiceConnecting] = React.useState(false);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const wasStreamingRef = React.useRef(streaming);
  const recognitionRef = React.useRef<{ stop: () => void } | null>(null);
  const voiceSessionRef = React.useRef<{
    session: VoiceStreamSession;
    keySource: "server" | "byok";
    baseText: string;
  } | null>(null);
  const voicePendingAbortRef = React.useRef(false);

  React.useEffect(() => {
    const consumePending = () => {
      try {
        const pending = localStorage.getItem(PENDING_PROMPT_KEY);
        if (pending) {
          localStorage.removeItem(PENDING_PROMPT_KEY);
          setValue(pending);
          setSlashDismissed(true);
          textareaRef.current?.focus();
        }
      } catch {
        // ignore storage errors
      }
    };
    consumePending();
    const onInsert = (event: Event) => {
      const detail = (event as CustomEvent<{ text?: string }>).detail;
      if (detail?.text) {
        try {
          localStorage.removeItem(PENDING_PROMPT_KEY);
        } catch {
          // ignore
        }
        setValue(detail.text);
        setSlashDismissed(true);
        textareaRef.current?.focus();
      } else {
        consumePending();
      }
    };
    window.addEventListener(INSERT_PROMPT_EVENT, onInsert);
    return () => window.removeEventListener(INSERT_PROMPT_EVENT, onInsert);
  }, []);

  React.useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (voiceSessionRef.current) {
        const active = voiceSessionRef.current;
        voiceSessionRef.current = null;
        void active.session.stop();
      }
    };
  }, []);

  const startBrowserDictation = () => {
    const speechWindow = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: ((event: { error?: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: ((event: { error?: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };
    const SpeechRec = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!SpeechRec) {
      toast.info("Voice dictation is not supported in this browser.");
      return;
    }
    const rec = new SpeechRec();
    rec.lang = preferences.sttLanguage === "auto" ? "en-US" : preferences.sttLanguage;
    rec.interimResults = false;
    rec.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((r) => r[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (transcript) {
        setValue((prev) => (prev ? `${prev.trimEnd()} ${transcript}` : transcript));
      }
    };
    rec.onerror = (event?: { error?: string }) => {
      setListening(false);
      recognitionRef.current = null;
      if (event?.error === "not-allowed" || event?.error === "service-not-allowed") {
        toast.error("Microphone permission denied. Allow mic access in your browser.");
      } else if (event?.error === "audio-capture") {
        toast.error("No microphone was found.");
      }
    };
    rec.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const toggleVoiceInput = async () => {
    if (listening && voiceSessionRef.current) {
      const active = voiceSessionRef.current;
      voiceSessionRef.current = null;
      setListening(false);
      const elapsedSeconds = await active.session.stop();
      if (active.keySource === "server" && elapsedSeconds > 0) {
        void voiceApi.recordUsage(elapsedSeconds).catch(() => {});
      }
      return;
    }

    if (listening && !voiceSessionRef.current) {
      voicePendingAbortRef.current = true;
      setListening(false);
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    if (preferences.sttEngine === "browser") {
      startBrowserDictation();
      return;
    }

    voicePendingAbortRef.current = false;
    setVoiceConnecting(true);
    try {
      const baseText = value.trimEnd();
      let committed = baseText;
      let keySource: "server" | "byok" = "server";

      const session = await startAssemblyAIVoiceStream(
        async () => {
          const issued = await voiceApi.getToken();
          keySource = issued.keySource;
          return issued.token;
        },
        {
          onCaptureStart: () => {
            setVoiceConnecting(false);
            setListening(true);
          },
          onTranscript: (text, isFinal) => {
            const clean = text.trim();
            if (!clean) return;
            const next = committed ? `${committed} ${clean}` : clean;
            setValue(next);
            if (isFinal) {
              committed = next;
            }
          },
          onError: (msg) => {
            toast.error(msg || "Voice stream error.");
          },
          onClose: (elapsedSeconds) => {
            voiceSessionRef.current = null;
            setListening(false);
            if (keySource === "server" && elapsedSeconds > 0) {
              void voiceApi.recordUsage(elapsedSeconds).catch(() => {});
            }
          },
        },
      );

      if (voicePendingAbortRef.current) {
        void session.stop();
        setListening(false);
        return;
      }

      voiceSessionRef.current = {
        session,
        keySource,
        baseText,
      };
      setListening(true);
    } catch (error) {
      const err = error as { status?: number; code?: string; message?: string } | null;
      if (err?.code === "KEY_REQUIRED" || err?.status === 402) {
        toast.error(err.message || "Free voice minutes used up. Add an AssemblyAI key in Speech settings.");
        openSettings("speech");
      } else if (err?.status === 401 || err?.code === "UNAUTHORIZED") {
        toast.error("Sign in to use AssemblyAI voice dictation.");
      } else if (err?.status === 0 || (err?.status && err.status >= 500)) {
        // Offline/unreachable backend fallback to browser dictation if available
        startBrowserDictation();
      } else {
        toast.error(err?.message || "Could not start voice dictation.");
      }
      setListening(false);
    } finally {
      setVoiceConnecting(false);
    }
  };

  React.useEffect(() => {
    const focusComposer = () => textareaRef.current?.focus();
    window.addEventListener("contexta:focus-composer", focusComposer);
    return () => window.removeEventListener("contexta:focus-composer", focusComposer);
  }, []);

  React.useEffect(() => {
    const wasStreaming = wasStreamingRef.current;
    wasStreamingRef.current = streaming;
    if (!wasStreaming || streaming || disabled || blockedReason != null) return;

    const active = document.activeElement;
    const inOtherField =
      active instanceof HTMLElement &&
      active !== document.body &&
      active !== textareaRef.current &&
      (active.tagName === "INPUT" ||
        active.tagName === "TEXTAREA" ||
        active.tagName === "SELECT" ||
        active.isContentEditable ||
        Boolean(active.closest('[role="dialog"]')));
    if (!inOtherField) {
      textareaRef.current?.focus({ preventScroll: true });
    }
  }, [streaming, disabled, blockedReason]);

  React.useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const line = 24;
    const max = line * 8;
    el.style.height = `${Math.min(el.scrollHeight, max)}px`;
    el.style.overflowY = el.scrollHeight > max ? "auto" : "hidden";
  }, [value]);

  const submit = () => {
    const trimmed = value.trim();
    if (!trimmed || streaming || disabled || blockedReason != null) return;
    onSend(trimmed);
    setValue("");
    textareaRef.current?.focus({ preventScroll: true });
  };

  const slashMatch = React.useMemo(() => {
    if (disabled || blockedReason != null || slashDismissed) return null;
    const m = value.match(/^\/([a-z0-9-_]*)$/i);
    return m ? m[1]!.toLowerCase() : null;
  }, [value, disabled, blockedReason, slashDismissed]);

  const slashItems = React.useMemo(() => {
    if (slashMatch === null) return [];
    const items = [
      ...prompts.map((p) => ({
        id: p.id,
        kind: "Prompt" as const,
        title: p.title,
        command: p.command,
        subtitle: p.oneliner,
        prompt: p.prompt,
      })),
      ...skills.map((s) => ({
        id: s.id,
        kind: "Skill" as const,
        title: s.name,
        command: s.command,
        subtitle: s.category,
        prompt: s.prompt,
      })),
    ];
    if (!slashMatch) return items.slice(0, 8);
    return items
      .filter(
        (item) =>
          item.command.toLowerCase().includes(slashMatch) ||
          item.title.toLowerCase().includes(slashMatch),
      )
      .slice(0, 8);
  }, [slashMatch, prompts, skills]);

  React.useEffect(() => {
    setSlashIndex(0);
  }, [slashMatch, slashItems.length]);

  const applySlashItem = (item: (typeof slashItems)[number]) => {
    setSlashDismissed(true);
    if (extractPromptVariables(item.prompt).length > 0) {
      setValue("");
      setPendingVarTemplate({ title: item.title, prompt: item.prompt });
      return;
    }
    setValue(item.prompt);
    textareaRef.current?.focus({ preventScroll: true });
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (slashMatch !== null && slashItems.length > 0) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setSlashIndex((i) => (i + 1) % slashItems.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setSlashIndex((i) => (i - 1 + slashItems.length) % slashItems.length);
        return;
      }
      if (event.key === "Tab" || (event.key === "Enter" && !event.shiftKey)) {
        event.preventDefault();
        const selected = slashItems[slashIndex];
        if (selected) applySlashItem(selected);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setSlashDismissed(true);
        return;
      }
    }
    if (preferences.enterToSend) {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        submit();
      }
    } else if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      submit();
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = Array.from(event.clipboardData.files ?? []);
    if (pasted.length > 0) {
      event.preventDefault();
      onFilesSelected(pasted);
    }
  };

  const reading = files.some((file) => file.status === "reading");
  const canSubmit =
    Boolean(value.trim()) && !streaming && !disabled && blockedReason == null;

  return (
    <div className="relative mx-auto w-full max-w-message px-4 sm:px-0">
      {slashMatch !== null && slashItems.length > 0 && (
        <div
          role="listbox"
          aria-label="Prompts and skills slash commands"
          className="animate-fade-in absolute bottom-[calc(100%+8px)] left-4 right-4 z-40 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-menu sm:left-0 sm:right-0"
        >
          <p className="px-2.5 pb-1 pt-1 text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--text-muted)]">
            Prompts &amp; Skills
          </p>
          <div className="max-h-56 overflow-y-auto space-y-0.5">
            {slashItems.map((item, idx) => {
              const hasVars = extractPromptVariables(item.prompt).length > 0;
              return (
                <button
                  key={`${item.kind}-${item.id}`}
                  type="button"
                  role="option"
                  aria-selected={idx === slashIndex}
                  onMouseEnter={() => setSlashIndex(idx)}
                  onClick={() => applySlashItem(item)}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors",
                    idx === slashIndex
                      ? "bg-[var(--surface-2)] text-[var(--text)]"
                      : "text-[var(--text)] hover:bg-[var(--surface-2)]",
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {item.kind === "Skill" ? (
                      <ScrollText className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                    ) : (
                      <NotebookPen className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                    )}
                    <span className="truncate font-medium">{item.title}</span>
                    <code className="shrink-0 rounded bg-[var(--bg)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">
                      {item.command}
                    </code>
                    {hasVars && (
                      <span className="shrink-0 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10.5px] text-[var(--accent-text)]">
                        {"{{vars}}"}
                      </span>
                    )}
                  </div>
                  <span className="hidden shrink-0 text-[11.5px] text-[var(--text-muted)] sm:inline">
                    {item.kind}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div
        className={cn(
          "rounded-[26px] border border-[var(--border)] bg-[var(--surface)] transition-[border-color,box-shadow] duration-150 focus-within:border-[var(--text-muted)]/60",
        )}
      >
        {files.length > 0 && (
          <ul className="flex flex-wrap gap-1.5 px-3 pt-3" aria-label="Attached files">
            {files.map((file) => (
              <li
                key={file.id}
                className={cn(
                  "flex max-w-full items-center gap-1.5 rounded-full border px-2 py-1 text-[12px]",
                  file.status === "failed"
                    ? "border-[var(--danger)]/40 bg-[var(--danger-soft)] text-[var(--text)]"
                    : "border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)]",
                )}
              >
                <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
                <span className="max-w-[160px] truncate">{file.name}</span>
                <span className="sr-only">
                  {file.status === "reading" ? "Reading file" : file.status === "ready" ? "Ready" : "Failed"}
                </span>
                {file.status === "reading" && (
                  <Loader2
                    className="h-3 w-3 shrink-0 animate-spin text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                )}
                {file.status === "ready" && (
                  <Check className="h-3 w-3 shrink-0 text-[var(--success)]" aria-hidden="true" />
                )}
                {file.status === "failed" && (
                  <>
                    <AlertCircle className="h-3 w-3 shrink-0 text-[var(--danger)]" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={() => onRetryFile(file.id)}
                      className="ring-focus inline-flex min-h-[24px] items-center gap-0.5 rounded px-1 text-[11px] font-medium text-[var(--accent-text)] hover:underline"
                    >
                      <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
                      Retry
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => onRemoveFile(file.id)}
                  aria-label={`Remove ${file.name}`}
                  className="ring-focus inline-flex min-h-[24px] min-w-[24px] items-center justify-center rounded-full p-0.5 text-[var(--text-muted)] hover:text-[var(--text)]"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="px-4 pb-3 pt-3.5">
          <label htmlFor="composer-input" className="sr-only">
            Ask about your documents
          </label>
          <textarea
            id="composer-input"
            name="message"
            aria-describedby="composer-hint"
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              setSlashDismissed(false);
            }}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder={blockedReason ? "Add your own key to keep going" : placeholder}
            disabled={disabled || blockedReason != null}
            className="max-h-[192px] min-h-[36px] w-full resize-none bg-transparent text-[15px] leading-6 text-[var(--text)] outline-none placeholder:text-[var(--text-muted)] disabled:cursor-not-allowed"
          />

          <div className="mt-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {canAttach && (
                <>
                  <input
                    ref={inputRef}
                    tabIndex={-1}
                    type="file"
                    accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                    multiple
                    className="sr-only"
                    aria-label="Attach documents"
                    onChange={(event) => {
                      const selected = Array.from(event.target.files ?? []);
                      if (selected.length > 0) onFilesSelected(selected);
                      event.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    aria-label="Attach documents"
                    title="Attach PDF, DOCX or TXT"
                    className="ring-focus inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                  >
                    <Plus className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </>
              )}
              {onToggleWebSearch && (
                <button
                  type="button"
                  onClick={onToggleWebSearch}
                  disabled={disabled || blockedReason != null}
                  aria-pressed={webSearchEnabled}
                  aria-label={webSearchEnabled ? "Disable web search" : "Search the web"}
                  title={
                    webSearchEnabled
                      ? "Browser web search enabled"
                      : "Search the web"
                  }
                  className={cn(
                    "ring-focus inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45",
                    webSearchEnabled
                      ? "border border-sky-400/40 bg-sky-400/10 text-sky-300"
                      : "text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]",
                  )}
                >
                  <Globe className="h-[15px] w-[15px]" strokeWidth={1.75} aria-hidden="true" />
                  <span className="hidden sm:inline">Search</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {modelLabel && (
                <span
                  title={`Model: ${modelLabel}`}
                  className="inline-flex h-8 select-none items-center px-2 text-[12px] font-medium text-[var(--text-muted)]"
                >
                  <span className="max-w-[160px] truncate">{modelLabel}</span>
                </span>
              )}

              <button
                type="button"
                onClick={() => void toggleVoiceInput()}
                disabled={disabled || voiceConnecting || blockedReason != null}
                aria-label={listening ? "Stop voice input" : "Voice input"}
                aria-pressed={listening}
                title={listening ? "Listening — click to stop" : "Dictate message"}
                className={cn(
                  "ring-focus relative inline-flex shrink-0 items-center justify-center rounded-full transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-45",
                  listening
                    ? "h-8 gap-1.5 bg-[var(--accent)] px-2.5 text-white shadow-sm hover:bg-[var(--accent-strong)]"
                    : "h-8 w-8 text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]",
                )}
              >
                {voiceConnecting ? (
                  <Loader2 className="h-[15px] w-[15px] animate-spin" aria-hidden="true" />
                ) : listening ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 animate-ping rounded-full bg-[var(--accent)]/40 motion-reduce:animate-none"
                    />
                    <AudioLines className="relative h-[15px] w-[15px] animate-pulse motion-reduce:animate-none" strokeWidth={2} aria-hidden="true" />
                    <span className="relative text-[11.5px] font-medium leading-none">Listening</span>
                  </>
                ) : (
                  <Mic className="h-[15px] w-[15px]" strokeWidth={1.75} aria-hidden="true" />
                )}
              </button>

              {streaming ? (
                <button
                  type="button"
                  onClick={onStop}
                  aria-label="Stop answering"
                  className="ring-focus inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface-2)] text-[var(--text)] transition-transform duration-150 hover:bg-[var(--border)] enabled:active:scale-[0.96]"
                >
                  <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={submit}
                  disabled={!canSubmit}
                  aria-label="Send message"
                  className={cn(
                    "ring-focus inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-[transform,opacity,background-color] duration-150 enabled:active:scale-[0.96]",
                    canSubmit
                      ? "bg-[var(--text)] text-[var(--bg)] hover:opacity-90"
                      : "cursor-not-allowed bg-[var(--surface-2)] text-[var(--text-muted)] opacity-65",
                  )}
                >
                  <ArrowUp className="h-[16px] w-[16px]" strokeWidth={2} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <p
        id="composer-hint"
        className={
          blockedReason || reading
            ? "mt-2 px-2 text-center text-[11.5px] text-[var(--text-muted)]"
            : "sr-only"
        }
        aria-live="polite"
      >
        {blockedReason ? (
          <span>{blockedReason}</span>
        ) : reading ? (
          <span>Reading your file… you can send once it’s ready.</span>
        ) : !hasReadyDocument ? (
          <span>Attach a PDF, DOCX, or TXT anytime, or ask a question now.</span>
        ) : (
          <span>
            {preferences.enterToSend
              ? "Enter to send · Shift + Enter for a new line"
              : "Ctrl/Cmd + Enter to send · Enter for a new line"}
          </span>
        )}
      </p>

      <PromptVariableDialog
        title={pendingVarTemplate?.title ?? "Fill prompt variables"}
        template={pendingVarTemplate?.prompt ?? null}
        onClose={() => setPendingVarTemplate(null)}
        onSubmit={(resolved) => {
          setValue(resolved);
          setSlashDismissed(true);
          textareaRef.current?.focus({ preventScroll: true });
        }}
      />
    </div>
  );
}
