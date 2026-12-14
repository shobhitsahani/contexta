"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { accountApi } from "@/lib/api";
import { useSessionGuard } from "@/lib/session-guard";
import { clearContextaStorage } from "@/lib/storage";
import { AppProvider } from "@/context/app-context";
import { Sidebar } from "@/components/sidebar";
import { UiProvider } from "@/components/ui-context";
import { OfflineBanner } from "@/components/banners";
import { KeyboardShortcutsDialog } from "@/components/dialogs/keyboard-shortcuts-dialog";
import { ApiKeyDialog } from "@/components/dialogs/api-key-dialog";
import { OutOfQuestionsDialog } from "@/components/dialogs/out-of-questions-dialog";
import { SettingsDialog } from "@/components/dialogs/settings-dialog";
import { CreateProjectDialog } from "@/components/dialogs/create-project-dialog";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const redirectToLogin = React.useCallback(() => {
    clearContextaStorage();
    router.replace("/login");
  }, [router]);
  const authStatus = useSessionGuard(redirectToLogin, accountApi.me);

  if (authStatus !== "ready") {
    return <div className="h-[100dvh] w-full bg-[var(--bg)]" />;
  }

  return (
    <AppProvider>
      <UiProvider>
        <a href="#main-content" className="skip-link">
          Skip to content
        </a>
        <div className="flex h-dvh w-full overflow-hidden bg-[var(--bg)] text-[var(--text)]">
          <Sidebar />
          <main id="main-content" tabIndex={-1} className="flex min-h-0 min-w-0 flex-1 flex-col focus:outline-none">
            <OfflineBanner />
            {children}
          </main>
        </div>
        <KeyboardShortcutsDialog />
        <ApiKeyDialog />
        <OutOfQuestionsDialog />
        <SettingsDialog />
        <CreateProjectDialog />
      </UiProvider>
    </AppProvider>
  );
}
