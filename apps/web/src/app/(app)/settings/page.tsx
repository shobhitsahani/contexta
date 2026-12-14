"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Download,
  KeyRound,
  LogOut,
  Moon,
  ShieldCheck,
  Sun,
  Trash2,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { accountApi, authApi, usageApi } from "@/lib/api";
import { clearContextaStorage } from "@/lib/storage";
import { ApiKeyForm } from "@/components/api-key-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

type Tab = "account" | "appearance" | "api-key" | "data";

const TABS: Array<{ id: Tab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "account", label: "Account", icon: User },
  { id: "appearance", label: "Appearance", icon: Moon },
  { id: "api-key", label: "API key", icon: KeyRound },
  { id: "data", label: "Data", icon: ShieldCheck },
];

interface MeState {
  email: string;
  name: string | null;
  emailVerified: boolean;
  privacyConsentAt: string | null;
}

export default function SettingsPage() {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [tab, setTab] = React.useState<Tab>("account");
  const [me, setMe] = React.useState<MeState | null>(null);
  const [meError, setMeError] = React.useState<string | null>(null);
  const [hasOwnKey, setHasOwnKey] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [deleteConfirm, setDeleteConfirm] = React.useState("");
  const [deleting, setDeleting] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);

  const refreshUsage = React.useCallback(() => {
    usageApi
      .get()
      .then((res) => setHasOwnKey(res.hasOwnKey))
      .catch(() => {});
  }, []);

  React.useEffect(() => {
    accountApi
      .me()
      .then((res) =>
        setMe({
          email: res.user.email,
          name: res.user.name,
          emailVerified: res.user.emailVerified,
          privacyConsentAt: res.user.privacyConsentAt,
        }),
      )
      .catch((error: unknown) => {
        setMeError(
          error instanceof Error
            ? error.message
            : "Could not load your account details.",
        );
      });
    refreshUsage();
  }, [refreshUsage]);

  const handleSignOut = async () => {
    try {
      await authApi.logout();
    } catch {
      // The local session may already be gone.
    }
    clearContextaStorage();
    router.push("/login");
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
      toast.error(
        error instanceof Error ? error.message : "Could not export your data.",
      );
    } finally {
      setExporting(false);
    }
  };

  const handleDelete = async () => {
    if (!me) return;
    if (deleteConfirm.trim().toLowerCase() !== me.email.toLowerCase()) return;
    setDeleting(true);
    try {
      await accountApi.deleteAccount({ confirm: deleteConfirm.trim() });
      clearContextaStorage();
      toast.success("Your account has been deleted.");
      router.push("/");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not delete your account.",
      );
    } finally {
      setDeleting(false);
    }
  };

  const tabLabel = TABS.find((item) => item.id === tab)?.label ?? "Account";

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard"
            aria-label="Back to chats"
            className="ring-focus inline-flex h-9 w-9 items-center justify-center rounded-[8px] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </Link>
          <div>
            <h1 className="text-[22px] font-semibold tracking-tight text-[var(--text)]">
              Settings
            </h1>
            <p className="text-[13px] text-[var(--text-muted)]">
              Account, appearance, API key and data.
            </p>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Settings sections"
          className="mt-7 flex flex-wrap gap-1 border-b border-[var(--border)] pb-2"
          onKeyDown={(event) => {
            const keys = ["ArrowRight", "ArrowLeft", "Home", "End"];
            if (!keys.includes(event.key)) return;
            event.preventDefault();
            const index = TABS.findIndex((item) => item.id === tab);
            let nextIndex = index;
            if (event.key === "ArrowRight") nextIndex = (index + 1) % TABS.length;
            if (event.key === "ArrowLeft") nextIndex = (index - 1 + TABS.length) % TABS.length;
            if (event.key === "Home") nextIndex = 0;
            if (event.key === "End") nextIndex = TABS.length - 1;
            const next = TABS[nextIndex]!;
            setTab(next.id);
            document.getElementById(`settings-tab-${next.id}`)?.focus();
          }}
        >
          {TABS.map((item) => {
            const Icon = item.icon;
            const selected = tab === item.id;
            return (
              <button
                key={item.id}
                role="tab"
                type="button"
                id={`settings-tab-${item.id}`}
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                aria-controls={`settings-panel-${item.id}`}
                onClick={() => setTab(item.id)}
                className={cn(
                  "ring-focus inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] px-3 text-[13px] font-medium transition-colors duration-150",
                  selected
                    ? "bg-[var(--accent-soft)] text-[var(--accent-text)]"
                    : "text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]",
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>

        <section
          role="tabpanel"
          id={`settings-panel-${tab}`}
          aria-labelledby={`settings-tab-${tab}`}
          className="mt-6"
        >
          <h2 className="sr-only">{tabLabel}</h2>

          {tab === "account" && (
            <div className="space-y-4">
              <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5">
                <h3 className="text-[15px] font-semibold text-[var(--text)]">
                  Your account
                </h3>
                {meError ? (
                  <p role="alert" className="mt-3 text-[13px] text-[var(--danger)]">
                    {meError}
                  </p>
                ) : !me ? (
                  <div className="mt-3 space-y-2" role="status">
                    <span className="web-shimmer block h-3 w-40" />
                    <span className="web-shimmer block h-3 w-56" />
                  </div>
                ) : (
                  <dl className="mt-4 space-y-3 text-[13.5px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="text-[var(--text-muted)]">Name</dt>
                      <dd className="font-medium text-[var(--text)]">
                        {me.name || "Not set"}
                      </dd>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="text-[var(--text-muted)]">Email</dt>
                      <dd className="break-all font-medium text-[var(--text)]">
                        {me.email}
                      </dd>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="text-[var(--text-muted)]">Email status</dt>
                      <dd
                        className={cn(
                          "inline-flex items-center gap-1.5 font-medium",
                          me.emailVerified
                            ? "text-[var(--success)]"
                            : "text-[var(--warning)]",
                        )}
                      >
                        {me.emailVerified && (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {me.emailVerified ? "Verified" : "Not verified"}
                      </dd>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="text-[var(--text-muted)]">Privacy notice</dt>
                      <dd className="font-medium text-[var(--text)]">
                        {me.privacyConsentAt ? "Accepted" : "Not accepted yet"}
                      </dd>
                    </div>
                  </dl>
                )}
              </div>

              <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5">
                <h3 className="text-[15px] font-semibold text-[var(--text)]">
                  Session
                </h3>
                <p className="mt-1 text-[13px] text-[var(--text-muted)]">
                  Sign out on this device. Your chats and documents stay in your account.
                </p>
                <Button variant="outline" className="mt-4" onClick={() => void handleSignOut()}>
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Sign out
                </Button>
              </div>
            </div>
          )}

          {tab === "appearance" && (
            <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5">
              <h3 className="text-[15px] font-semibold text-[var(--text)]">Theme</h3>
              <p className="mt-1 text-[13px] text-[var(--text-muted)]">
                Dark is the default. Your choice is saved in this browser.
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {(
                  [
                    { value: "dark", label: "Dark", icon: Moon },
                    { value: "light", label: "Light", icon: Sun },
                  ] as const
                ).map((option) => {
                  const Icon = option.icon;
                  const selected = theme === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setTheme(option.value)}
                      className={cn(
                        "ring-focus flex items-center gap-3 rounded-[10px] border p-4 text-left transition-colors duration-150",
                        selected
                          ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                          : "border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)]/40",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "flex h-9 w-9 items-center justify-center rounded-full",
                          selected
                            ? "bg-[var(--accent)] text-white"
                            : "bg-[var(--surface-2)] text-[var(--text-muted)]",
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-medium text-[var(--text)]">
                          {option.label}
                        </span>
                        <span className="block text-[12px] text-[var(--text-muted)]">
                          {option.value === "dark"
                            ? "Black and purple, easier at night"
                            : "White and purple, easier in daylight"}
                        </span>
                      </span>
                      {selected && (
                        <Check
                          className="h-4 w-4 shrink-0 text-[var(--accent-text)]"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === "api-key" && (
            <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5">
              <h3 className="text-[15px] font-semibold text-[var(--text)]">
                Your API key
              </h3>
              <p className="mt-1 text-[13px] text-[var(--text-muted)]">
                {hasOwnKey
                  ? "A key is saved. You are not using the free daily questions."
                  : "Add your own key to keep going after the free questions run out."}
              </p>
              <div className="mt-5">
                <ApiKeyForm onUpdated={refreshUsage} />
              </div>
            </div>
          )}

          {tab === "data" && (
            <div className="space-y-4">
              <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5">
                <h3 className="text-[15px] font-semibold text-[var(--text)]">
                  Export your data
                </h3>
                <p className="mt-1 text-[13px] text-[var(--text-muted)]">
                  Download your account details, chats, documents and settings as JSON.
                </p>
                <Button
                  variant="outline"
                  className="mt-4"
                  onClick={() => void handleExport()}
                  aria-disabled={exporting}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  {exporting ? "Preparing…" : "Export data"}
                </Button>
              </div>

              <div className="rounded-[12px] border border-[var(--danger)]/35 bg-[var(--danger-soft)] p-5">
                <h3 className="text-[15px] font-semibold text-[var(--text)]">
                  Delete your account
                </h3>
                <p className="mt-1 text-[13px] text-[var(--text-muted)]">
                  This removes your account, chats and documents. It cannot be undone.
                </p>
                <Button
                  variant="destructive"
                  className="mt-4"
                  onClick={() => setDeleteOpen(true)}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Delete account
                </Button>
              </div>
            </div>
          )}
        </section>
      </div>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete your account?</DialogTitle>
            <DialogDescription>
              This removes your account, chats, documents and saved keys. It cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4 space-y-3">
            <label
              htmlFor="delete-confirm"
              className="block text-[13px] text-[var(--text-muted)]"
            >
              Type your email address to confirm
            </label>
            <Input
              id="delete-confirm"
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
                onClick={() => void handleDelete()}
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
    </div>
  );
}
