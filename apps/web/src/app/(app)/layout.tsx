"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { accountApi } from "@/lib/api";
import { useSessionGuard } from "@/lib/session-guard";
import { AppSkeleton } from "@/components/app-skeleton";
import { AppProvider } from "@/context/app-context";
import { Button } from "@/components/ui/button";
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
    router.replace("/login");
  }, [router]);
  const { status: authStatus, isSlow, retry } = useSessionGuard(
    redirectToLogin,
    accountApi.me,
  );
  const retryLockRef = React.useRef(false);

  React.useEffect(() => {
    if (authStatus === "error") {
      retryLockRef.current = false;
    }
  }, [authStatus]);

  const handleRetry = React.useCallback(() => {
    if (retryLockRef.current || authStatus !== "error") return;
    retryLockRef.current = true;
    retry();
  }, [authStatus, retry]);

  if (authStatus === "error") {
    return (
      <div
        role="alert"
        className="flex h-dvh w-full flex-col items-center justify-center bg-[var(--bg)] px-6 text-center text-[var(--text)]"
      >
        <div className="flex max-w-sm flex-col items-center gap-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--danger-soft)] text-[var(--danger-text)]">
            <AlertCircle className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-[18px] font-semibold tracking-[-0.01em]">
              Can&apos;t connect.
            </h1>
            <p className="text-[14px] leading-relaxed text-[var(--text-muted)]">
              We couldn&apos;t reach Contexta to verify your session. Your cached data is still here.
            </p>
          </div>
          <Button onClick={handleRetry}>Retry</Button>
        </div>
      </div>
    );
  }

  if (authStatus !== "ready") {
    return <AppSkeleton slow={isSlow} />;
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
