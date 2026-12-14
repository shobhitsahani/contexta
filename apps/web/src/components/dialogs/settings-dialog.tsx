"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Copy,
  Database,
  Info,
  Lightbulb,
  LogOut,
  MessageSquare,
  Mic,
  Minus,
  Plus,
  Search,
  Settings,
  Trash2,
  User,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { accountApi, authApi, settingsApi, usageApi, voiceApi } from "@/lib/api";
import { clearContextaStorage } from "@/lib/storage";
import type { VoiceUsage } from "@contexta/shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useUi, type SettingsTab } from "@/components/ui-context";
import { getSystemTheme, useTheme, type Theme } from "@/lib/theme";
import {
  usePreferences,
  type ChatDirection,
  type ClockFormat,
  type MessageFontSize,
  type SpeechEngine,
  type WeekStartsOn,
  type WhileGeneratingEnter,
} from "@/lib/preferences";
import { cn } from "@/lib/utils";

interface MeState {
  email: string;
  name: string | null;
  emailVerified: boolean;
  privacyConsentAt: string | null;
}

const NAV_ITEMS: Array<{
  id: SettingsTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "general", label: "General", icon: Settings },
  { id: "chat", label: "Chat", icon: MessageSquare },
  { id: "speech", label: "Speech", icon: Mic },
  { id: "data", label: "Data & Privacy", icon: Database },
  { id: "memories", label: "Memories", icon: Lightbulb },
  { id: "account", label: "Account", icon: User },
  { id: "about", label: "About", icon: Info },
];

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="mb-2 mt-6 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] first:mt-0">
      {children}
    </h3>
  );
}

function SettingRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-[42px] items-center justify-between gap-4 py-1.5">
      <div className="flex min-w-0 items-center gap-1.5">
        <span className="text-[13.5px] font-medium text-[var(--text)]">{label}</span>
        {hint && (
          <span
            title={hint}
            aria-label={hint}
            className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        )}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function SettingSwitch({
  checked,
  onCheckedChange,
  label,
}: {
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "ring-focus relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors duration-150",
        checked ? "bg-[var(--accent-strong)]" : "border-[var(--border)] bg-[var(--surface-2)]",
      )}
    >
      <span
        className={cn(
          "pointer-events-none block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform duration-150",
          checked ? "translate-x-[18px]" : "translate-x-[3px]",
        )}
      />
    </button>
  );
}

function SettingSelect<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (next: T) => void;
  options: Array<{ value: T; label: string }>;
  label: string;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value as T)}
      className="ring-focus h-8 rounded-[8px] border border-[var(--border)] bg-[var(--surface-2)] px-2.5 text-[13px] font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)]/50"
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}

export function SettingsDialog() {
  const router = useRouter();
  const { settingsOpen, setSettingsOpen, settingsTab, setSettingsTab, setApiKeyOpen } = useUi();
  const { theme, setTheme } = useTheme();
  const { preferences, update } = usePreferences();

  const [query, setQuery] = React.useState("");
  const [memoryQuery, setMemoryQuery] = React.useState("");
  const [newMemoryText, setNewMemoryText] = React.useState("");
  const [addingMemory, setAddingMemory] = React.useState(false);

  const [me, setMe] = React.useState<MeState | null>(null);
  const [meError, setMeError] = React.useState<string | null>(null);
  const [hasOwnKey, setHasOwnKey] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);
  const [revoking, setRevoking] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [deleteConfirm, setDeleteConfirm] = React.useState("");
  const [deleting, setDeleting] = React.useState(false);
  const [copiedDiagnostics, setCopiedDiagnostics] = React.useState(false);
  const [voiceUsage, setVoiceUsage] = React.useState<VoiceUsage | null>(null);
  const [voiceKeyInput, setVoiceKeyInput] = React.useState("");
  const [savingVoiceKey, setSavingVoiceKey] = React.useState(false);
  const [voiceAuthRequired, setVoiceAuthRequired] = React.useState(false);

  const refreshVoice = React.useCallback(() => {
    voiceApi
      .getUsage()
      .then((res) => {
        setVoiceUsage(res);
        setVoiceAuthRequired(false);
      })
      .catch((err: unknown) => {
        const status = (err as { status?: number } | null)?.status;
        if (status === 401) {
          setVoiceAuthRequired(true);
        }
      });
  }, []);

  const refreshUsage = React.useCallback(() => {
    usageApi
      .get()
      .then((res) => setHasOwnKey(res.hasOwnKey))
      .catch(() => {});
  }, []);

  React.useEffect(() => {
    if (!settingsOpen) return;
    accountApi
      .me()
      .then((res) => {
        setMe({
          email: res.user.email,
          name: res.user.name,
          emailVerified: res.user.emailVerified,
          privacyConsentAt: res.user.privacyConsentAt,
        });
        setMeError(null);
      })
      .catch((error: unknown) => {
        setMeError(
          error instanceof Error ? error.message : "Could not load account details.",
        );
      });
    refreshUsage();
    refreshVoice();
  }, [settingsOpen, refreshUsage, refreshVoice]);

  const handleSaveVoiceKey = async (event: React.FormEvent) => {
    event.preventDefault();
    const key = voiceKeyInput.trim();
    if (!key) return;
    setSavingVoiceKey(true);
    try {
      await voiceApi.setKey(key);
      setVoiceKeyInput("");
      toast.success("AssemblyAI key verified and saved");
      refreshVoice();
    } catch (error) {
      const status = (error as { status?: number } | null)?.status;
      if (status === 401) {
        setVoiceAuthRequired(true);
        toast.error("Please sign in first to save your AssemblyAI key.");
      } else {
        toast.error(error instanceof Error ? error.message : "Could not save AssemblyAI key.");
      }
    } finally {
      setSavingVoiceKey(false);
    }
  };

  const handleDeleteVoiceKey = async () => {
    setSavingVoiceKey(true);
    try {
      await voiceApi.deleteKey();
      toast.success("AssemblyAI key removed");
      refreshVoice();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not remove AssemblyAI key.");
    } finally {
      setSavingVoiceKey(false);
    }
  };

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const blob = await accountApi.exportData();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "contexta-account-export.json";
      link.click();
      URL.revokeObjectURL(url);
      toast.success("Your data export is downloading.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not export your data.");
    } finally {
      setExporting(false);
    }
  };

  const handleRevokeKey = async () => {
    if (revoking || !hasOwnKey) return;
    setRevoking(true);
    try {
      await settingsApi.deleteLlmKey();
      setHasOwnKey(false);
      toast.success("Provider API key revoked.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not revoke API key.");
    } finally {
      setRevoking(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await authApi.logout();
    } catch {
      // Session may already be cleared.
    }
    clearContextaStorage();
    setSettingsOpen(false);
    router.push("/login");
  };

  const handleDeleteAccount = async () => {
    if (!me) return;
    if (deleteConfirm.trim().toLowerCase() !== me.email.toLowerCase()) return;
    setDeleting(true);
    try {
      await accountApi.deleteAccount({ confirm: deleteConfirm.trim() });
      clearContextaStorage();
      toast.success("Your account has been deleted.");
      setDeleteOpen(false);
      setSettingsOpen(false);
      router.push("/");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete your account.");
    } finally {
      setDeleting(false);
    }
  };

  const handleCopyDiagnostics = async () => {
    const text = [
      "App: Contexta",
      "Version: 0.1.0",
      "Environment: Web",
      `Theme: ${theme}`,
      `UI Scale: ${preferences.uiScale}%`,
      `Viewport: ${window.innerWidth}x${window.innerHeight}`,
      `UserAgent: ${navigator.userAgent}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedDiagnostics(true);
      toast.success("Diagnostics copied.");
      setTimeout(() => setCopiedDiagnostics(false), 1800);
    } catch {
      toast.error("Could not copy diagnostics.");
    }
  };

  const handleAddMemory = () => {
    const trimmed = newMemoryText.trim();
    if (!trimmed) return;
    const next = [
      {
        id: `${Date.now()}`,
        text: trimmed,
        createdAt: new Date().toISOString(),
      },
      ...preferences.memories,
    ];
    update({ memories: next });
    setNewMemoryText("");
    setAddingMemory(false);
    toast.success("Memory saved.");
  };

  const handleRemoveMemory = (id: string) => {
    update({ memories: preferences.memories.filter((m) => m.id !== id) });
  };

  const normalizedQuery = query.trim().toLowerCase();
  const matches = (keywords: string) =>
    !normalizedQuery || keywords.toLowerCase().includes(normalizedQuery);

  const visibleTabs = React.useMemo(() => {
    if (!normalizedQuery) return NAV_ITEMS;
    const tabKeywords: Record<SettingsTab, string> = {
      general:
        "general appearance theme dark light system language font size ui scale chat direction clock format week starts layout sidebar labels maximize chat space center welcome scroll to end session rail mobile display chat title notifications unread count notify play sound accessibility keep screen awake",
      chat:
        "chat sending enter to send while generating steer drafts resize images paste long text commands @ + / messages markdown collapse latex thinking smooth streaming rich text tool details conversations switch to chats auto-scroll endpoints temporary chat fork prompts",
      speech:
        "speech to text stt engine browser language auto transcribe auto send preset text to speech tts voice autoplay cloud voices",
      data:
        "data privacy export import json shared chats manage files archive api keys provider revoke danger zone delete tts cache all chats",
      memories: "memories memory reference saved memories search",
      account:
        "account profile picture display name email verified privacy notice connected accounts session sign out danger zone delete",
      about: "about version app environment diagnostics copy",
    };
    return NAV_ITEMS.filter(
      (item) =>
        item.label.toLowerCase().includes(normalizedQuery) ||
        tabKeywords[item.id].includes(normalizedQuery),
    );
  }, [normalizedQuery]);

  const activeTab: SettingsTab =
    normalizedQuery && !visibleTabs.some((t) => t.id === settingsTab) && visibleTabs[0]
      ? visibleTabs[0].id
      : settingsTab;

  const filteredMemories = React.useMemo(() => {
    const q = memoryQuery.trim().toLowerCase();
    if (!q) return preferences.memories;
    return preferences.memories.filter((m) => m.text.toLowerCase().includes(q));
  }, [memoryQuery, preferences.memories]);

  return (
    <>
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent
          hideClose
          className="flex h-[min(640px,88vh)] w-full max-w-[780px] flex-col overflow-hidden rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-0"
        >
          {/* Header */}
          <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-6 py-4">
            <DialogTitle className="text-[17px] font-semibold tracking-tight text-[var(--text)]">
              Settings
            </DialogTitle>
            <DialogDescription className="sr-only">
              Manage general, chat, speech, data, memories, account, and about settings.
            </DialogDescription>
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              aria-label="Close settings"
              className="ring-focus inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Two-column body */}
          <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
            {/* Left sidebar */}
            <aside className="flex shrink-0 flex-col gap-2 border-b border-[var(--border)] p-3 sm:w-[220px] sm:border-b-0 sm:border-r">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search settings"
                  aria-label="Search settings"
                  className="ring-focus h-8 w-full rounded-[8px] border border-[var(--border)] bg-[var(--bg)] pl-8 pr-7 text-[13px] text-[var(--text)] placeholder:text-[var(--text-muted)]"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text)]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <nav
                aria-label="Settings categories"
                className="flex gap-1 overflow-x-auto sm:flex-col sm:overflow-visible"
              >
                {visibleTabs.map((item) => {
                  const Icon = item.icon;
                  const selected = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSettingsTab(item.id)}
                      aria-current={selected ? "page" : undefined}
                      className={cn(
                        "ring-focus flex shrink-0 items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-[13.5px] font-medium transition-colors duration-150 sm:w-full",
                        selected
                          ? "bg-[var(--surface-2)] text-[var(--text)]"
                          : "text-[var(--text-muted)] hover:bg-[var(--surface-2)]/60 hover:text-[var(--text)]",
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
                {visibleTabs.length === 0 && (
                  <p className="px-2 py-2 text-[12.5px] text-[var(--text-muted)]">
                    No matching settings.
                  </p>
                )}
              </nav>
            </aside>

            {/* Right scrollable content */}
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
              {activeTab === "general" && (
                <div>
                  <SectionHeading>Appearance</SectionHeading>
                  {matches("theme dark light system") && (
                    <SettingRow label="Theme">
                      <SettingSelect<Theme | "system">
                        label="Theme"
                        value={theme}
                        onChange={(next) => {
                          if (next === "system") {
                            setTheme(getSystemTheme());
                          } else {
                            setTheme(next);
                          }
                        }}
                        options={[
                          { value: "system", label: "System" },
                          { value: "dark", label: "Dark" },
                          { value: "light", label: "Light" },
                        ]}
                      />
                    </SettingRow>
                  )}
                  {matches("language english") && (
                    <SettingRow label="Language">
                      <SettingSelect
                        label="Language"
                        value={preferences.language}
                        onChange={(next) => update({ language: next })}
                        options={[
                          { value: "en-US", label: "en-US" },
                          { value: "en-GB", label: "en-GB" },
                        ]}
                      />
                    </SettingRow>
                  )}
                  {matches("message font size small medium large") && (
                    <SettingRow label="Message Font Size">
                      <SettingSelect<MessageFontSize>
                        label="Message Font Size"
                        value={preferences.messageFontSize}
                        onChange={(next) => update({ messageFontSize: next })}
                        options={[
                          { value: "small", label: "Small" },
                          { value: "medium", label: "Medium" },
                          { value: "large", label: "Large" },
                        ]}
                      />
                    </SettingRow>
                  )}
                  {matches("ui scale") && (
                    <SettingRow label="UI scale">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          aria-label="Decrease UI scale"
                          disabled={preferences.uiScale <= 90}
                          onClick={() =>
                            update({ uiScale: Math.max(90, preferences.uiScale - 5) })
                          }
                          className="ring-focus inline-flex h-7 w-7 items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)] disabled:opacity-40"
                        >
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <span className="w-11 text-center text-[13px] font-medium tabular-nums text-[var(--text)]">
                          {preferences.uiScale}%
                        </span>
                        <button
                          type="button"
                          aria-label="Increase UI scale"
                          disabled={preferences.uiScale >= 110}
                          onClick={() =>
                            update({ uiScale: Math.min(110, preferences.uiScale + 5) })
                          }
                          className="ring-focus inline-flex h-7 w-7 items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)] disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </SettingRow>
                  )}
                  {matches("chat direction auto ltr rtl") && (
                    <SettingRow label="Chat direction">
                      <SettingSelect<ChatDirection>
                        label="Chat direction"
                        value={preferences.chatDirection}
                        onChange={(next) => update({ chatDirection: next })}
                        options={[
                          { value: "auto", label: "Auto" },
                          { value: "ltr", label: "LTR" },
                          { value: "rtl", label: "RTL" },
                        ]}
                      />
                    </SettingRow>
                  )}
                  {matches("clock format system 12h 24h") && (
                    <SettingRow label="Clock Format">
                      <SettingSelect<ClockFormat>
                        label="Clock Format"
                        value={preferences.clockFormat}
                        onChange={(next) => update({ clockFormat: next })}
                        options={[
                          { value: "system", label: "System" },
                          { value: "12h", label: "12-hour" },
                          { value: "24h", label: "24-hour" },
                        ]}
                      />
                    </SettingRow>
                  )}
                  {matches("week starts on system sunday monday") && (
                    <SettingRow label="Week Starts On">
                      <SettingSelect<WeekStartsOn>
                        label="Week Starts On"
                        value={preferences.weekStartsOn}
                        onChange={(next) => update({ weekStartsOn: next })}
                        options={[
                          { value: "system", label: "System" },
                          { value: "sunday", label: "Sunday" },
                          { value: "monday", label: "Monday" },
                        ]}
                      />
                    </SettingRow>
                  )}

                  <SectionHeading>Layout</SectionHeading>
                  {matches("open sidebar sections as pages") && (
                    <SettingRow label="Open sidebar sections as pages">
                      <SettingSwitch
                        label="Open sidebar sections as pages"
                        checked={preferences.openSidebarSectionsAsPages}
                        onCheckedChange={(next) => update({ openSidebarSectionsAsPages: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("show sidebar labels") && (
                    <SettingRow label="Show sidebar labels">
                      <SettingSwitch
                        label="Show sidebar labels"
                        checked={preferences.showSidebarLabels}
                        onCheckedChange={(next) => update({ showSidebarLabels: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("maximize chat space") && (
                    <SettingRow label="Maximize chat space">
                      <SettingSwitch
                        label="Maximize chat space"
                        checked={preferences.maximizeChatSpace}
                        onCheckedChange={(next) => update({ maximizeChatSpace: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("center chat input on welcome screen") && (
                    <SettingRow label="Center Chat Input on Welcome Screen">
                      <SettingSwitch
                        label="Center Chat Input on Welcome Screen"
                        checked={preferences.centerChatInputOnWelcome}
                        onCheckedChange={(next) => update({ centerChatInputOnWelcome: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("scroll to the end button") && (
                    <SettingRow label="Scroll to the end button">
                      <SettingSwitch
                        label="Scroll to the end button"
                        checked={preferences.showScrollToEnd}
                        onCheckedChange={(next) => update({ showScrollToEnd: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("open the session rail when work starts") && (
                    <SettingRow
                      label="Open the session rail when work starts"
                      hint="Automatically show the side rail during active tasks"
                    >
                      <SettingSwitch
                        label="Open the session rail when work starts"
                        checked={preferences.openSessionRailWhenWorkStarts}
                        onCheckedChange={(next) =>
                          update({ openSessionRailWhenWorkStarts: next })
                        }
                      />
                    </SettingRow>
                  )}
                  {matches("show chat beside the sidebar on mobile") && (
                    <SettingRow
                      label="Show chat beside the sidebar on mobile"
                      hint="Keep chat visible beside the sidebar drawer on small screens"
                    >
                      <SettingSwitch
                        label="Show chat beside the sidebar on mobile"
                        checked={preferences.showChatBesideSidebarOnMobile}
                        onCheckedChange={(next) =>
                          update({ showChatBesideSidebarOnMobile: next })
                        }
                      />
                    </SettingRow>
                  )}
                  {matches("display chat title in tab") && (
                    <SettingRow label="Display chat title in tab">
                      <SettingSwitch
                        label="Display chat title in tab"
                        checked={preferences.displayChatTitleInTab}
                        onCheckedChange={(next) => update({ displayChatTitleInTab: next })}
                      />
                    </SettingRow>
                  )}

                  <SectionHeading>Notifications</SectionHeading>
                  {matches("show unread count in the tab title") && (
                    <SettingRow label="Show unread count in the tab title">
                      <SettingSwitch
                        label="Show unread count in the tab title"
                        checked={preferences.showUnreadCountInTab}
                        onCheckedChange={(next) => update({ showUnreadCountInTab: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("notify me when a reply arrives") && (
                    <SettingRow label="Notify me when a reply arrives">
                      <SettingSwitch
                        label="Notify me when a reply arrives"
                        checked={preferences.notifyOnReply}
                        onCheckedChange={(next) => update({ notifyOnReply: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("play a sound for new replies") && (
                    <SettingRow label="Play a sound for new replies">
                      <SettingSwitch
                        label="Play a sound for new replies"
                        checked={preferences.playSoundOnReply}
                        onCheckedChange={(next) => update({ playSoundOnReply: next })}
                      />
                    </SettingRow>
                  )}

                  <SectionHeading>Accessibility</SectionHeading>
                  {matches("keep screen awake during response generation") && (
                    <SettingRow label="Keep screen awake during response generation">
                      <SettingSwitch
                        label="Keep screen awake during response generation"
                        checked={preferences.keepScreenAwake}
                        onCheckedChange={(next) => update({ keepScreenAwake: next })}
                      />
                    </SettingRow>
                  )}
                </div>
              )}

              {activeTab === "chat" && (
                <div>
                  <SectionHeading>Sending</SectionHeading>
                  {matches("press enter to send messages") && (
                    <SettingRow
                      label="Press Enter to send messages"
                      hint="When off, press Ctrl/Cmd + Enter to send and Enter for a new line"
                    >
                      <SettingSwitch
                        label="Press Enter to send messages"
                        checked={preferences.enterToSend}
                        onCheckedChange={(next) => update({ enterToSend: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("while generating enter will steer queue") && (
                    <SettingRow
                      label="While generating, Enter will"
                      hint="Choose what pressing Enter does while the assistant is streaming"
                    >
                      <SettingSelect<WhileGeneratingEnter>
                        label="While generating, Enter will"
                        value={preferences.whileGeneratingEnter}
                        onChange={(next) => update({ whileGeneratingEnter: next })}
                        options={[
                          { value: "steer", label: "Steer" },
                          { value: "queue", label: "Queue" },
                          { value: "disabled", label: "Disabled" },
                        ]}
                      />
                    </SettingRow>
                  )}
                  {matches("save drafts locally") && (
                    <SettingRow label="Save drafts locally">
                      <SettingSwitch
                        label="Save drafts locally"
                        checked={preferences.saveDraftsLocally}
                        onCheckedChange={(next) => update({ saveDraftsLocally: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("resize images before upload") && (
                    <SettingRow label="Resize images before upload">
                      <SettingSwitch
                        label="Resize images before upload"
                        checked={preferences.resizeImagesBeforeUpload}
                        onCheckedChange={(next) => update({ resizeImagesBeforeUpload: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("paste long text as a file") && (
                    <SettingRow
                      label="Paste long text as a file"
                      hint="Convert very large clipboard pastes into an attached text file"
                    >
                      <SettingSwitch
                        label="Paste long text as a file"
                        checked={preferences.pasteLongTextAsFile}
                        onCheckedChange={(next) => update({ pasteLongTextAsFile: next })}
                      />
                    </SettingRow>
                  )}

                  <SectionHeading>Commands</SectionHeading>
                  {matches('toggle command "@" endpoints models presets') && (
                    <SettingRow label='Toggle command "@" for switching endpoints, models, presets, etc.'>
                      <SettingSwitch
                        label="Toggle command @"
                        checked={preferences.commandAtEndpoints}
                        onCheckedChange={(next) => update({ commandAtEndpoints: next })}
                      />
                    </SettingRow>
                  )}
                  {matches('toggle command "+" multi-response') && (
                    <SettingRow label='Toggle command "+" for adding a multi-response setting'>
                      <SettingSwitch
                        label="Toggle command +"
                        checked={preferences.commandPlusMultiResponse}
                        onCheckedChange={(next) => update({ commandPlusMultiResponse: next })}
                      />
                    </SettingRow>
                  )}
                  {matches('toggle command "/" prompt keyboard') && (
                    <SettingRow label='Toggle command "/" for selecting a prompt via keyboard'>
                      <SettingSwitch
                        label="Toggle command /"
                        checked={preferences.commandSlashPrompts}
                        onCheckedChange={(next) => update({ commandSlashPrompts: next })}
                      />
                    </SettingRow>
                  )}

                  <SectionHeading>Messages</SectionHeading>
                  {matches("render user messages as markdown") && (
                    <SettingRow label="Render user messages as markdown">
                      <SettingSwitch
                        label="Render user messages as markdown"
                        checked={preferences.renderUserMarkdown}
                        onCheckedChange={(next) => update({ renderUserMarkdown: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("collapse long user messages") && (
                    <SettingRow
                      label="Collapse long user messages"
                      hint="Truncate lengthy user prompts with an expand toggle"
                    >
                      <SettingSwitch
                        label="Collapse long user messages"
                        checked={preferences.collapseLongUserMessages}
                        onCheckedChange={(next) => update({ collapseLongUserMessages: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("parsing latex in messages") && (
                    <SettingRow label="Parsing LaTeX in messages (may affect performance)">
                      <SettingSwitch
                        label="Parsing LaTeX in messages"
                        checked={preferences.parseLatex}
                        onCheckedChange={(next) => update({ parseLatex: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("open thinking dropdowns by default") && (
                    <SettingRow
                      label="Open Thinking Dropdowns by Default"
                      hint="Automatically expand reasoning blocks when available"
                    >
                      <SettingSwitch
                        label="Open Thinking Dropdowns by Default"
                        checked={preferences.openThinkingByDefault}
                        onCheckedChange={(next) => update({ openThinkingByDefault: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("smooth streaming text fade in new words") && (
                    <SettingRow label="Smooth streaming text (fade in new words)">
                      <SettingSwitch
                        label="Smooth streaming text"
                        checked={preferences.smoothStreaming}
                        onCheckedChange={(next) => update({ smoothStreaming: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("copy messages as rich text") && (
                    <SettingRow
                      label="Copy messages as rich text"
                      hint="Preserve formatting when copying assistant replies"
                    >
                      <SettingSwitch
                        label="Copy messages as rich text"
                        checked={preferences.copyAsRichText}
                        onCheckedChange={(next) => update({ copyAsRichText: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("auto-expand tool details") && (
                    <SettingRow label="Auto-expand tool details">
                      <SettingSwitch
                        label="Auto-expand tool details"
                        checked={preferences.autoExpandToolDetails}
                        onCheckedChange={(next) => update({ autoExpandToolDetails: next })}
                      />
                    </SettingRow>
                  )}

                  <SectionHeading>Conversations</SectionHeading>
                  {matches("switch to chats on new chat") && (
                    <SettingRow label="Switch to Chats on new chat">
                      <SettingSwitch
                        label="Switch to Chats on new chat"
                        checked={preferences.switchToChatsOnNewChat}
                        onCheckedChange={(next) => update({ switchToChatsOnNewChat: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("auto-scroll to latest message on chat open") && (
                    <SettingRow label="Auto-Scroll to latest message on chat open">
                      <SettingSwitch
                        label="Auto-Scroll to latest message on chat open"
                        checked={preferences.autoScrollOnOpen}
                        onCheckedChange={(next) => update({ autoScrollOnOpen: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("enable switching endpoints mid-conversation") && (
                    <SettingRow label="Enable switching Endpoints mid-conversation">
                      <SettingSwitch
                        label="Enable switching Endpoints mid-conversation"
                        checked={preferences.enableSwitchingEndpointsMidConvo}
                        onCheckedChange={(next) =>
                          update({ enableSwitchingEndpointsMidConvo: next })
                        }
                      />
                    </SettingRow>
                  )}
                  {matches("temporary chat by default") && (
                    <SettingRow
                      label="Temporary Chat by default"
                      hint="Start new chats without saving history"
                    >
                      <SettingSwitch
                        label="Temporary Chat by default"
                        checked={preferences.temporaryChatByDefault}
                        onCheckedChange={(next) => update({ temporaryChatByDefault: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("use default fork option") && (
                    <SettingRow
                      label="Use default fork option"
                      hint="Fork conversations using your default branch behavior"
                    >
                      <SettingSwitch
                        label="Use default fork option"
                        checked={preferences.useDefaultForkOption}
                        onCheckedChange={(next) => update({ useDefaultForkOption: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("start fork from target message by default") && (
                    <SettingRow label="Start fork from target message by default">
                      <SettingSwitch
                        label="Start fork from target message by default"
                        checked={preferences.startForkFromTargetMessage}
                        onCheckedChange={(next) => update({ startForkFromTargetMessage: next })}
                      />
                    </SettingRow>
                  )}

                  <SectionHeading>Prompts</SectionHeading>
                  {matches("always make new prompt versions production") && (
                    <SettingRow label="Always make new prompt versions production">
                      <SettingSwitch
                        label="Always make new prompt versions production"
                        checked={preferences.alwaysMakePromptProduction}
                        onCheckedChange={(next) => update({ alwaysMakePromptProduction: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("send prompts immediately when selected") && (
                    <SettingRow label="Send prompts immediately when selected">
                      <SettingSwitch
                        label="Send prompts immediately when selected"
                        checked={preferences.sendPromptsImmediately}
                        onCheckedChange={(next) => update({ sendPromptsImmediately: next })}
                      />
                    </SettingRow>
                  )}
                </div>
              )}

              {activeTab === "speech" && (
                <div>
                  <SectionHeading>Speech to Text</SectionHeading>
                  {matches("speech to text") && (
                    <SettingRow label="Speech to Text">
                      <SettingSwitch
                        label="Speech to Text"
                        checked={preferences.speechToText}
                        onCheckedChange={(next) => update({ speechToText: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("engine browser external") && (
                    <SettingRow label="Engine">
                      <SettingSelect<SpeechEngine>
                        label="Speech to Text Engine"
                        value={preferences.sttEngine}
                        onChange={(next) => update({ sttEngine: next })}
                        options={[
                          { value: "external", label: "AssemblyAI (Streaming)" },
                          { value: "browser", label: "Browser (Web Speech)" },
                        ]}
                      />
                    </SettingRow>
                  )}
                  {matches("language") && (
                    <SettingRow label="Language">
                      <SettingSelect
                        label="Speech Language"
                        value={preferences.sttLanguage}
                        onChange={(next) => update({ sttLanguage: next })}
                        options={[
                          { value: "en-US", label: "English (US)" },
                          { value: "en-GB", label: "English (UK)" },
                          { value: "auto", label: "Auto-detect" },
                        ]}
                      />
                    </SettingRow>
                  )}
                  {matches("auto transcribe audio") && (
                    <SettingRow label="Auto transcribe audio">
                      <SettingSwitch
                        label="Auto transcribe audio"
                        checked={preferences.autoTranscribeAudio}
                        onCheckedChange={(next) => update({ autoTranscribeAudio: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("auto send text") && (
                    <SettingRow label="Auto send text">
                      <SettingSwitch
                        label="Auto send text"
                        checked={preferences.autoSendText}
                        onCheckedChange={(next) => update({ autoSendText: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("speech input preset") && (
                    <SettingRow
                      label="Speech Input preset"
                      hint="Apply recommended browser speech defaults"
                    >
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          update({
                            speechToText: true,
                            sttEngine: "browser",
                            autoTranscribeAudio: true,
                          });
                          toast.success("Speech input preset applied.");
                        }}
                      >
                        Apply preset
                      </Button>
                    </SettingRow>
                  )}

                  {matches("assemblyai voice allowance key byok") && (
                    <div className="mt-4 space-y-3 rounded-[12px] border border-[var(--border)] bg-[var(--surface-2)]/50 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-[13.5px] font-medium text-[var(--text)]">
                            AssemblyAI Voice Quota &amp; BYOK
                          </p>
                          <p className="text-[12px] text-[var(--text-muted)]">
                            {voiceUsage?.hasOwnKey
                              ? "Unlimited streaming with your personal AssemblyAI key."
                              : voiceUsage
                                ? `${Math.floor(voiceUsage.freeSecondsRemaining / 60)}m ${String(voiceUsage.freeSecondsRemaining % 60).padStart(2, "0")}s of ${Math.floor(voiceUsage.freeSecondsCap / 60)}m 00s free remaining.`
                                : "3m 00s free streaming allowance, then bring your own AssemblyAI key."}
                          </p>
                        </div>
                        {voiceUsage?.hasOwnKey && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void handleDeleteVoiceKey()}
                            disabled={savingVoiceKey}
                          >
                            Remove key
                          </Button>
                        )}
                      </div>

                      {voiceAuthRequired ? (
                        <p className="text-[12px] text-[var(--text-muted)]">
                          Sign in to track free voice minutes or save an encrypted AssemblyAI key.
                        </p>
                      ) : (
                        <form onSubmit={(e) => void handleSaveVoiceKey(e)} className="flex items-center gap-2">
                          <Input
                            type="password"
                            aria-label="AssemblyAI API key"
                            placeholder="Paste AssemblyAI API key…"
                            value={voiceKeyInput}
                            onChange={(e) => setVoiceKeyInput(e.target.value)}
                            disabled={savingVoiceKey}
                            className="h-9 flex-1 font-mono text-[12.5px]"
                          />
                          <Button
                            type="submit"
                            size="sm"
                            disabled={savingVoiceKey || voiceKeyInput.trim().length < 8}
                          >
                            {savingVoiceKey ? "Saving…" : voiceUsage?.hasOwnKey ? "Replace" : "Save key"}
                          </Button>
                        </form>
                      )}
                    </div>
                  )}

                  <SectionHeading>Text to Speech</SectionHeading>
                  {matches("text to speech") && (
                    <SettingRow label="Text to Speech">
                      <SettingSwitch
                        label="Text to Speech"
                        checked={preferences.textToSpeech}
                        onCheckedChange={(next) => update({ textToSpeech: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("engine browser external") && (
                    <SettingRow label="Engine">
                      <SettingSelect<SpeechEngine>
                        label="Text to Speech Engine"
                        value={preferences.ttsEngine}
                        onChange={(next) => update({ ttsEngine: next })}
                        options={[
                          { value: "external", label: "AssemblyAI (Streaming)" },
                          { value: "browser", label: "Browser (Web Speech)" },
                        ]}
                      />
                    </SettingRow>
                  )}
                  {matches("voice") && (
                    <SettingRow label="Voice">
                      <SettingSelect
                        label="Voice"
                        value={preferences.ttsVoice}
                        onChange={(next) => update({ ttsVoice: next })}
                        options={[
                          { value: "Default", label: "System Default" },
                          { value: "Natural", label: "Natural" },
                        ]}
                      />
                    </SettingRow>
                  )}
                  {matches("autoplay latest message") && (
                    <SettingRow label="Autoplay Latest Message">
                      <SettingSwitch
                        label="Autoplay Latest Message"
                        checked={preferences.autoplayLatestMessage}
                        onCheckedChange={(next) => update({ autoplayLatestMessage: next })}
                      />
                    </SettingRow>
                  )}
                  {matches("use cloud-based voices") && (
                    <SettingRow label="Use cloud-based voices">
                      <SettingSwitch
                        label="Use cloud-based voices"
                        checked={preferences.useCloudVoices}
                        onCheckedChange={(next) => update({ useCloudVoices: next })}
                      />
                    </SettingRow>
                  )}
                </div>
              )}

              {activeTab === "data" && (
                <div>
                  <SectionHeading>Your Data</SectionHeading>
                  {matches("export your data json") && (
                    <SettingRow
                      label="Export account data (JSON)"
                      hint="Download your account details, chats, documents, and settings"
                    >
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void handleExport()}
                        disabled={exporting}
                      >
                        {exporting ? "Preparing…" : "Export"}
                      </Button>
                    </SettingRow>
                  )}
                  {matches("manage files") && (
                    <SettingRow label="Manage Files">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setSettingsOpen(false);
                          router.push("/documents");
                        }}
                      >
                        Manage
                      </Button>
                    </SettingRow>
                  )}

                  <SectionHeading>API Keys</SectionHeading>
                  {matches("provider api keys manage") && (
                    <SettingRow label="Provider API keys">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setSettingsOpen(false);
                          setApiKeyOpen(true);
                        }}
                      >
                        Manage
                      </Button>
                    </SettingRow>
                  )}
                  {matches("revoke all provider api keys") && (
                    <SettingRow label="Revoke all provider API keys">
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={!hasOwnKey || revoking}
                        onClick={() => void handleRevokeKey()}
                      >
                        {revoking ? "Revoking…" : "Revoke"}
                      </Button>
                    </SettingRow>
                  )}

                  <SectionHeading>Danger Zone</SectionHeading>
                  {matches("delete tts cache storage") && (
                    <SettingRow label="Delete TTS cache storage">
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => toast.success("TTS cache cleared.")}
                      >
                        Delete
                      </Button>
                    </SettingRow>
                  )}
                  {matches("delete account") && (
                    <SettingRow label="Delete account">
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => setDeleteOpen(true)}
                      >
                        Delete
                      </Button>
                    </SettingRow>
                  )}
                </div>
              )}

              {activeTab === "memories" && (
                <div>
                  <SectionHeading>Memory</SectionHeading>
                  <SettingRow
                    label="Reference saved memories"
                    hint="Include saved memories as context in conversations"
                  >
                    <SettingSwitch
                      label="Reference saved memories"
                      checked={preferences.referenceSavedMemories}
                      onCheckedChange={(next) => update({ referenceSavedMemories: next })}
                    />
                  </SettingRow>

                  <SectionHeading>All Memories</SectionHeading>
                  <div className="mb-4 flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search
                        className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={memoryQuery}
                        onChange={(event) => setMemoryQuery(event.target.value)}
                        placeholder="Search memories"
                        aria-label="Search memories"
                        className="ring-focus h-8 w-full rounded-[8px] border border-[var(--border)] bg-[var(--bg)] pl-8 pr-3 text-[13px] text-[var(--text)] placeholder:text-[var(--text-muted)]"
                      />
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label="Add memory"
                      onClick={() => setAddingMemory((prev) => !prev)}
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>

                  {addingMemory && (
                    <div className="mb-4 flex items-center gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--bg)] p-2">
                      <Input
                        value={newMemoryText}
                        onChange={(event) => setNewMemoryText(event.target.value)}
                        placeholder="Write something to remember..."
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            handleAddMemory();
                          }
                        }}
                        className="h-8 text-[13px]"
                      />
                      <Button size="sm" onClick={handleAddMemory}>
                        Save
                      </Button>
                    </div>
                  )}

                  {filteredMemories.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-10 text-center">
                      <Info className="mb-2 h-5 w-5 text-[var(--text-muted)]" aria-hidden="true" />
                      <p className="text-[13.5px] font-medium text-[var(--text)]">
                        No memories yet
                      </p>
                      <p className="mt-1 text-[12px] text-[var(--text-muted)]">
                        No memories. Create them manually with the + button above.
                      </p>
                    </div>
                  ) : (
                    <ul className="space-y-2">
                      {filteredMemories.map((memory) => (
                        <li
                          key={memory.id}
                          className="flex items-start justify-between gap-3 rounded-[10px] border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5"
                        >
                          <p className="text-[13px] text-[var(--text)]">{memory.text}</p>
                          <button
                            type="button"
                            aria-label="Delete memory"
                            onClick={() => handleRemoveMemory(memory.id)}
                            className="shrink-0 text-[var(--text-muted)] hover:text-[var(--danger)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {activeTab === "account" && (
                <div>
                  <SectionHeading>Profile</SectionHeading>
                  {meError ? (
                    <p role="alert" className="py-2 text-[13px] text-[var(--danger)]">
                      {meError}
                    </p>
                  ) : !me ? (
                    <div className="space-y-2 py-2" role="status">
                      <span className="web-shimmer block h-3 w-40" />
                      <span className="web-shimmer block h-3 w-56" />
                    </div>
                  ) : (
                    <>
                      <SettingRow label="Display name">
                        <span className="text-[13px] font-medium text-[var(--text-muted)]">
                          {me.name || "Not set"}
                        </span>
                      </SettingRow>
                      <SettingRow label="Email">
                        <span className="break-all text-[13px] font-medium text-[var(--text-muted)]">
                          {me.email}
                        </span>
                      </SettingRow>
                      <SettingRow label="Email status">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 text-[13px] font-medium",
                            me.emailVerified
                              ? "text-[var(--success)]"
                              : "text-[var(--warning)]",
                          )}
                        >
                          {me.emailVerified && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                          {me.emailVerified ? "Verified" : "Not verified"}
                        </span>
                      </SettingRow>
                      <SettingRow label="Privacy notice">
                        <span className="text-[13px] font-medium text-[var(--text-muted)]">
                          {me.privacyConsentAt ? "Accepted" : "Not accepted yet"}
                        </span>
                      </SettingRow>
                    </>
                  )}

                  <SectionHeading>Session</SectionHeading>
                  <SettingRow label="Sign out on this device">
                    <Button variant="outline" size="sm" onClick={() => void handleSignOut()}>
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                      Sign out
                    </Button>
                  </SettingRow>

                  <SectionHeading>Danger Zone</SectionHeading>
                  <SettingRow label="Delete account">
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => setDeleteOpen(true)}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Delete
                    </Button>
                  </SettingRow>
                </div>
              )}

              {activeTab === "about" && (
                <div>
                  <SectionHeading>About</SectionHeading>
                  <SettingRow label="App">
                    <span className="text-[13px] font-medium text-[var(--text-muted)]">
                      Contexta
                    </span>
                  </SettingRow>
                  <SettingRow label="Version">
                    <span className="font-mono text-[13px] text-[var(--text-muted)]">
                      0.1.0
                    </span>
                  </SettingRow>
                  <SettingRow label="Environment">
                    <span className="text-[13px] font-medium text-[var(--text-muted)]">
                      Web
                    </span>
                  </SettingRow>
                  <div className="mt-4 flex items-center justify-between gap-4 border-t border-[var(--border)] pt-4">
                    <p className="text-[12.5px] text-[var(--text-muted)]">
                      Copy this block when opening a support issue so maintainers can identify the build you&apos;re running.
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                      onClick={() => void handleCopyDiagnostics()}
                    >
                      {copiedDiagnostics ? (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {copiedDiagnostics ? "Copied" : "Copy diagnostics"}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete your account?</DialogTitle>
            <DialogDescription>
              This removes your account, chats, documents, and saved keys. It cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4 space-y-3">
            <label
              htmlFor="settings-delete-confirm"
              className="block text-[13px] text-[var(--text-muted)]"
            >
              Type your email address to confirm
            </label>
            <Input
              id="settings-delete-confirm"
              name="delete-confirm"
              spellCheck={false}
              value={deleteConfirm}
              autoComplete="off"
              onChange={(event) => setDeleteConfirm(event.target.value)}
              placeholder={me?.email ?? "you@example.com"}
            />
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="ghost" onClick={() => setDeleteOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={() => void handleDeleteAccount()}
                disabled={
                  deleting ||
                  !me ||
                  deleteConfirm.trim().toLowerCase() !== me.email.toLowerCase()
                }
              >
                {deleting ? "Deleting…" : "Delete account"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
