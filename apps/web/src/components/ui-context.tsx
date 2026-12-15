"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/app-context";

export type SettingsTab =
  | "general"
  | "chat"
  | "speech"
  | "data"
  | "memories"
  | "account"
  | "about";

export type SidebarView = "chats" | "projects" | "skills" | "prompts" | "bookmarks" | "web";

interface UiContextValue {
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (value: boolean) => void;
  toggleSidebar: () => void;
  sidebarView: SidebarView;
  setSidebarView: (view: SidebarView) => void;
  createProjectOpen: boolean;
  setCreateProjectOpen: (open: boolean) => void;
  mobileSidebarOpen: boolean;
  setMobileSidebarOpen: (value: boolean) => void;
  shortcutsOpen: boolean;
  setShortcutsOpen: (value: boolean) => void;
  apiKeyOpen: boolean;
  setApiKeyOpen: (value: boolean) => void;
  outOfQuestionsOpen: boolean;
  setOutOfQuestionsOpen: (value: boolean) => void;
  settingsOpen: boolean;
  setSettingsOpen: (value: boolean) => void;
  settingsTab: SettingsTab;
  setSettingsTab: (tab: SettingsTab) => void;
  openSettings: (tab?: SettingsTab) => void;
  newChat: () => void;
}

const UiContext = React.createContext<UiContextValue | null>(null);

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

export function UiProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { createChat } = useApp();
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(true);
  const [sidebarView, setSidebarView] = React.useState<SidebarView>("chats");
  const [createProjectOpen, setCreateProjectOpen] = React.useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = React.useState(false);
  const [shortcutsOpen, setShortcutsOpen] = React.useState(false);
  const [apiKeyOpen, setApiKeyOpen] = React.useState(false);
  const [outOfQuestionsOpen, setOutOfQuestionsOpen] = React.useState(false);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [settingsTab, setSettingsTab] = React.useState<SettingsTab>("general");

  const openSettings = React.useCallback((tab?: SettingsTab) => {
    if (tab) setSettingsTab(tab);
    setSettingsOpen(true);
  }, []);

  const toggleSidebar = React.useCallback(() => {
    if (window.matchMedia("(min-width: 1024px)").matches) {
      setSidebarCollapsed((value) => !value);
    } else {
      setMobileSidebarOpen((value) => !value);
    }
  }, []);

  const newChat = React.useCallback(() => {
    createChat("New chat", []);
    router.push("/dashboard");
    setMobileSidebarOpen(false);
  }, [createChat, router]);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();

      if (mod && key === "k") {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent("contexta:open-search"));
        return;
      }
      if (mod && event.shiftKey && key === "o") {
        event.preventDefault();
        newChat();
        return;
      }
      if (mod && key === "b") {
        event.preventDefault();
        toggleSidebar();
        return;
      }
      if (mod && event.shiftKey && key === "d") {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent("contexta:toggle-documents"));
        return;
      }
      if (key === "/" && !isTypingTarget(event.target)) {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent("contexta:focus-composer"));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [newChat, toggleSidebar]);

  const value = React.useMemo(
    () => ({
      sidebarCollapsed,
      setSidebarCollapsed,
      toggleSidebar,
      sidebarView,
      setSidebarView,
      createProjectOpen,
      setCreateProjectOpen,
      mobileSidebarOpen,
      setMobileSidebarOpen,
      shortcutsOpen,
      setShortcutsOpen,
      apiKeyOpen,
      setApiKeyOpen,
      outOfQuestionsOpen,
      setOutOfQuestionsOpen,
      settingsOpen,
      setSettingsOpen,
      settingsTab,
      setSettingsTab,
      openSettings,
      newChat,
    }),
    [
      sidebarCollapsed,
      toggleSidebar,
      sidebarView,
      createProjectOpen,
      mobileSidebarOpen,
      shortcutsOpen,
      apiKeyOpen,
      outOfQuestionsOpen,
      settingsOpen,
      settingsTab,
      openSettings,
      newChat,
    ],
  );

  return <UiContext.Provider value={value}>{children}</UiContext.Provider>;
}

export function useUi(): UiContextValue {
  const ctx = React.useContext(UiContext);
  if (!ctx) throw new Error("useUi must be used within UiProvider");
  return ctx;
}
