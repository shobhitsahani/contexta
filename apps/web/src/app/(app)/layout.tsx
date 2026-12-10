"use client";

import { AppProvider } from "@/context/app-context";
import { Sidebar } from "@/components/sidebar";
import { UiProvider } from "@/components/ui-context";
import { OfflineBanner } from "@/components/banners";
import { KeyboardShortcutsDialog } from "@/components/dialogs/keyboard-shortcuts-dialog";
import { ApiKeyDialog } from "@/components/dialogs/api-key-dialog";
import { OutOfQuestionsDialog } from "@/components/dialogs/out-of-questions-dialog";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppProvider>
      <UiProvider>
        <div className="flex h-dvh w-full overflow-hidden bg-[var(--bg)] text-[var(--text)]">
          <Sidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <OfflineBanner />
            {children}
          </div>
        </div>
        <KeyboardShortcutsDialog />
        <ApiKeyDialog />
        <OutOfQuestionsDialog />
      </UiProvider>
    </AppProvider>
  );
}
