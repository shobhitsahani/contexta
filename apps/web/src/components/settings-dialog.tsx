"use client";

import * as React from "react";
import { accountApi, usageApi } from "@/lib/api";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ByokKeyForm } from "@/components/byok-key-form";
import { Download, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdated?: () => void;
}

export function SettingsDialog({ open, onOpenChange, onUpdated }: SettingsDialogProps) {
  const [usage, setUsage] = React.useState<{
    freeTokensUsed: number;
    freeTokensCap: number;
    freeTokensRemaining: number;
    freeQuestionsUsed?: number;
    freeQuestionsCap?: number;
    freeQuestionsRemaining?: number;
    hasOwnKey: boolean;
    keyRequired: boolean;
  } | null>(null);
  const [accountInput, setAccountInput] = React.useState("");
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);

  const loadData = React.useCallback(async () => {
    try {
      const u = await usageApi.get();
      setUsage(u);
    } catch {
      // Settings stay usable while the API is waking up.
    }
  }, []);

  React.useEffect(() => {
    if (open) loadData();
  }, [open, loadData]);

  const handleExport = async () => {
    setExporting(true);
    try {
      const blob = await accountApi.exportData();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "contexta-export.json";
      anchor.click();
      URL.revokeObjectURL(url);
      toast.success("Export downloaded");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not export your data");
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteAccount = async () => {
    const value = accountInput.trim();
    if (!value) {
      toast.error("Enter your password or email to confirm.");
      return;
    }
    setDeleting(true);
    try {
      // The API checks the password for password accounts and the typed
      // email for Google-only accounts.
      await accountApi.deleteAccount({ password: value, confirm: value });
      toast.success("Your account and data were deleted.");
      window.location.href = "/";
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete your account");
      setDeleting(false);
    }
  };

  const questionsCap = usage?.freeQuestionsCap ?? 10;
  const questionsUsed =
    usage?.freeQuestionsUsed ?? Math.max(0, questionsCap - (usage?.freeQuestionsRemaining ?? questionsCap));
  const questionsLeft =
    usage?.freeQuestionsRemaining ?? Math.max(0, questionsCap - questionsUsed);
  const pct =
    questionsCap > 0
      ? Math.min(100, Math.round((questionsUsed / questionsCap) * 100))
      : 0;
  const hasOwnKey = usage?.hasOwnKey ?? false;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>API Keys &amp; Usage</DialogTitle>
          <DialogDescription>
            Use your free allowance or connect a personal LLM key for unlimited queries.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-5 space-y-5">
          {/* Free Allowance Meter */}
          <div className="rounded-[16px] border border-[var(--border)] bg-[var(--bg-secondary)]/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                Free Query Allowance
              </span>
              <Badge variant={hasOwnKey ? "success" : "accent"}>
                {hasOwnKey ? "BYOK Active" : `${questionsLeft} questions left`}
              </Badge>
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-[24px] font-semibold tracking-tight text-[var(--text-primary)]">
                {questionsLeft.toLocaleString()}
              </span>
              <span className="text-[12px] text-[var(--text-secondary)]">
                of {questionsCap.toLocaleString()} free questions remaining
              </span>
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg)]">
              <div
                className={cn(
                  "h-full rounded-full transition-[width] duration-300 ease-apple",
                  pct > 90 ? "bg-[var(--danger)]" : pct > 75 ? "bg-[var(--warning)]" : "bg-[var(--accent)]",
                )}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          <ByokKeyForm onUpdated={() => { void loadData(); onUpdated?.(); }} />

          {/* Phase 9: account export and deletion */}
          <div className="space-y-3 border-t border-[var(--border)] pt-4">
            <p className="text-[12px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
              Account
            </p>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={handleExport}
              disabled={exporting}
            >
              <Download className="h-4 w-4" strokeWidth={1.5} />
              <span>{exporting ? "Preparing export..." : "Export my data (JSON)"}</span>
            </Button>

            {confirmDelete ? (
              <div
                role="alert"
                className="space-y-2.5 rounded-[12px] border border-[var(--danger)]/30 bg-[var(--danger)]/5 p-3.5"
              >
                <p className="text-[13px] text-[var(--text-primary)]">
                  This permanently deletes your documents, chats, and keys. Type your password or
                  account email to confirm.
                </p>
                <Input
                  aria-label="Password or email"
                  type="password"
                  value={accountInput}
                  onChange={(event) => setAccountInput(event.target.value)}
                  autoComplete="current-password"
                />
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={handleDeleteAccount}
                    disabled={deleting}
                  >
                    {deleting ? "Deleting..." : "Delete everything"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setConfirmDelete(false);
                      setAccountInput("");
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                type="button"
                variant="ghost"
                className="w-full text-[var(--danger)]"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                <span>Delete account</span>
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
