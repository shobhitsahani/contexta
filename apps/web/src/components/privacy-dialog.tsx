"use client";

import * as React from "react";
import { accountApi } from "@/lib/api";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ShieldAlert } from "lucide-react";
import { toast } from "sonner";

interface PrivacyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAccepted: () => void;
}

/**
 * Phase 10: first-upload privacy notice. The notice text and version come
 * from the API so the checkbox and the stored consent always match. Uploads
 * only continue after the acknowledgement has been recorded server-side.
 */
export function PrivacyDialog({ open, onOpenChange, onAccepted }: PrivacyDialogProps) {
  const [text, setText] = React.useState<string>("");
  const [version, setVersion] = React.useState<string>("");
  const [checked, setChecked] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setChecked(false);
    setError(null);
    accountApi
      .me()
      .then((res) => {
        setText(res.privacy.text);
        setVersion(res.privacy.version);
      })
      .catch(() => {
        setError("Could not load the privacy notice. Check your connection and try again.");
      });
  }, [open]);

  const handleAccept = async () => {
    if (!checked) return;
    setSaving(true);
    setError(null);
    try {
      await accountApi.privacyAck(version || undefined);
      toast.success("Privacy notice accepted");
      onAccepted();
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not save your acknowledgement. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-[var(--warning)]/12 text-[var(--warning)]">
            <ShieldAlert className="h-5 w-5" strokeWidth={1.5} />
          </div>
          <DialogTitle>Before your first upload</DialogTitle>
          <DialogDescription>
            Please read how your documents are processed on the free plan.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-4 space-y-4">
          <div className="rounded-[14px] border border-[var(--border)] bg-[var(--bg-secondary)]/50 p-4 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
            {text || "Loading the privacy notice..."}
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 text-[13.5px] text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={checked}
              onChange={(event) => setChecked(event.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-[var(--border)] accent-[var(--accent)]"
            />
            <span>
              I understand and agree to this processing. I will not upload confidential or
              sensitive files.
            </span>
          </label>

          {error && (
            <p role="alert" className="text-[13px] text-[var(--danger)]">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={handleAccept} disabled={!checked || saving}>
              {saving ? "Saving..." : "Agree and continue"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
