"use client";

import * as React from "react";
import { onContextaStorageCleared } from "@/lib/storage";

export type MessageFontSize = "small" | "medium" | "large";
export type ChatDirection = "auto" | "ltr" | "rtl";
export type ClockFormat = "system" | "12h" | "24h";
export type WeekStartsOn = "system" | "sunday" | "monday";
export type WhileGeneratingEnter = "steer" | "queue" | "disabled";
export type SpeechEngine = "browser" | "external";

export interface SavedMemory {
  id: string;
  text: string;
  createdAt: string;
}

export interface SavedProject {
  id: string;
  name: string;
  description: string;
  createdAt: string;
}

export interface UserPreferences {
  // General -> Appearance
  language: string;
  messageFontSize: MessageFontSize;
  uiScale: number;
  chatDirection: ChatDirection;
  clockFormat: ClockFormat;
  weekStartsOn: WeekStartsOn;
  // General -> Layout
  openSidebarSectionsAsPages: boolean;
  showSidebarLabels: boolean;
  maximizeChatSpace: boolean;
  centerChatInputOnWelcome: boolean;
  showScrollToEnd: boolean;
  openSessionRailWhenWorkStarts: boolean;
  showChatBesideSidebarOnMobile: boolean;
  displayChatTitleInTab: boolean;
  // General -> Notifications
  showUnreadCountInTab: boolean;
  notifyOnReply: boolean;
  playSoundOnReply: boolean;
  // General -> Accessibility
  keepScreenAwake: boolean;

  // Chat -> Sending
  enterToSend: boolean;
  whileGeneratingEnter: WhileGeneratingEnter;
  saveDraftsLocally: boolean;
  resizeImagesBeforeUpload: boolean;
  pasteLongTextAsFile: boolean;
  // Chat -> Commands
  commandAtEndpoints: boolean;
  commandPlusMultiResponse: boolean;
  commandSlashPrompts: boolean;
  // Chat -> Messages
  renderUserMarkdown: boolean;
  collapseLongUserMessages: boolean;
  parseLatex: boolean;
  openThinkingByDefault: boolean;
  smoothStreaming: boolean;
  copyAsRichText: boolean;
  autoExpandToolDetails: boolean;
  // Chat -> Conversations
  switchToChatsOnNewChat: boolean;
  autoScrollOnOpen: boolean;
  enableSwitchingEndpointsMidConvo: boolean;
  temporaryChatByDefault: boolean;
  useDefaultForkOption: boolean;
  startForkFromTargetMessage: boolean;
  // Chat -> Prompts
  alwaysMakePromptProduction: boolean;
  sendPromptsImmediately: boolean;

  // Speech -> STT
  speechToText: boolean;
  sttEngine: SpeechEngine;
  sttLanguage: string;
  autoTranscribeAudio: boolean;
  autoSendText: boolean;
  // Speech -> TTS
  textToSpeech: boolean;
  ttsEngine: SpeechEngine;
  ttsVoice: string;
  autoplayLatestMessage: boolean;
  useCloudVoices: boolean;

  // Memories
  referenceSavedMemories: boolean;
  memories: SavedMemory[];

  // Projects
  projects: SavedProject[];
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  language: "en-US",
  messageFontSize: "medium",
  uiScale: 100,
  chatDirection: "auto",
  clockFormat: "system",
  weekStartsOn: "system",

  openSidebarSectionsAsPages: false,
  showSidebarLabels: true,
  maximizeChatSpace: false,
  centerChatInputOnWelcome: true,
  showScrollToEnd: true,
  openSessionRailWhenWorkStarts: false,
  showChatBesideSidebarOnMobile: false,
  displayChatTitleInTab: true,

  showUnreadCountInTab: false,
  notifyOnReply: false,
  playSoundOnReply: false,

  keepScreenAwake: false,

  enterToSend: true,
  whileGeneratingEnter: "steer",
  saveDraftsLocally: true,
  resizeImagesBeforeUpload: true,
  pasteLongTextAsFile: false,

  commandAtEndpoints: true,
  commandPlusMultiResponse: true,
  commandSlashPrompts: true,

  renderUserMarkdown: true,
  collapseLongUserMessages: false,
  parseLatex: true,
  openThinkingByDefault: false,
  smoothStreaming: true,
  copyAsRichText: true,
  autoExpandToolDetails: false,

  switchToChatsOnNewChat: false,
  autoScrollOnOpen: true,
  enableSwitchingEndpointsMidConvo: true,
  temporaryChatByDefault: false,
  useDefaultForkOption: false,
  startForkFromTargetMessage: false,

  alwaysMakePromptProduction: false,
  sendPromptsImmediately: false,

  speechToText: false,
  sttEngine: "external",
  sttLanguage: "en-US",
  autoTranscribeAudio: false,
  autoSendText: false,

  textToSpeech: false,
  ttsEngine: "browser",
  ttsVoice: "Default",
  autoplayLatestMessage: false,
  useCloudVoices: false,

  referenceSavedMemories: true,
  memories: [],
  projects: [],
};

const STORAGE_KEY = "contexta-preferences";
const FONT_SIZE_MAP: Record<MessageFontSize, string> = {
  small: "14px",
  medium: "15px",
  large: "16.5px",
};

const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cachedPrefs: UserPreferences = DEFAULT_PREFERENCES;

onContextaStorageCleared(() => {
  cachedRaw = null;
  cachedPrefs = DEFAULT_PREFERENCES;
  applyPreferencesToDom(DEFAULT_PREFERENCES);
  listeners.forEach((listener) => listener());
});

function readPreferences(): UserPreferences {
  if (typeof window === "undefined") return DEFAULT_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) return cachedPrefs;
    cachedRaw = raw;
    if (!raw) {
      cachedPrefs = DEFAULT_PREFERENCES;
      return cachedPrefs;
    }
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    cachedPrefs = {
      ...DEFAULT_PREFERENCES,
      ...parsed,
      uiScale:
        typeof parsed.uiScale === "number" && parsed.uiScale >= 90 && parsed.uiScale <= 110
          ? parsed.uiScale
          : DEFAULT_PREFERENCES.uiScale,
      messageFontSize:
        parsed.messageFontSize === "small" ||
        parsed.messageFontSize === "medium" ||
        parsed.messageFontSize === "large"
          ? parsed.messageFontSize
          : DEFAULT_PREFERENCES.messageFontSize,
      memories: Array.isArray(parsed.memories) ? parsed.memories : DEFAULT_PREFERENCES.memories,
      projects: Array.isArray(parsed.projects) ? parsed.projects : DEFAULT_PREFERENCES.projects,
    };
    return cachedPrefs;
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function applyPreferencesToDom(prefs: UserPreferences): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.style.setProperty("--message-max-width", prefs.maximizeChatSpace ? "1040px" : "720px");
  root.style.setProperty("--chat-font-size", FONT_SIZE_MAP[prefs.messageFontSize]);
  root.style.fontSize = `${prefs.uiScale}%`;
  if (prefs.chatDirection === "ltr" || prefs.chatDirection === "rtl") {
    root.setAttribute("dir", prefs.chatDirection);
  } else {
    root.removeAttribute("dir");
  }
}

export function updatePreferences(patch: Partial<UserPreferences>): void {
  const next: UserPreferences = { ...readPreferences(), ...patch };
  try {
    const raw = JSON.stringify(next);
    window.localStorage.setItem(STORAGE_KEY, raw);
    cachedRaw = raw;
  } catch {
    // Private mode / disabled storage: still apply in memory for this visit.
  }
  cachedPrefs = next;
  applyPreferencesToDom(next);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) {
      applyPreferencesToDom(readPreferences());
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getServerSnapshot(): UserPreferences {
  return DEFAULT_PREFERENCES;
}

export function usePreferences(): {
  preferences: UserPreferences;
  update: (patch: Partial<UserPreferences>) => void;
} {
  const preferences = React.useSyncExternalStore(
    subscribe,
    readPreferences,
    getServerSnapshot,
  );

  React.useEffect(() => {
    applyPreferencesToDom(preferences);
  }, [preferences]);

  return { preferences, update: updatePreferences };
}
