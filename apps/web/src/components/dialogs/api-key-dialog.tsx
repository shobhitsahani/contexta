"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiKeyForm } from "@/components/api-key-form";
import { useUi } from "@/components/ui-context";

export function ApiKeyDialog() {
  const { apiKeyOpen, setApiKeyOpen } = useUi();

  return (
    <Dialog open={apiKeyOpen} onOpenChange={setApiKeyOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Use your own API key</DialogTitle>
          <DialogDescription>
            Keep chatting after the free questions, or use a private key for confidential
            documents.
          </DialogDescription>
        </DialogHeader>
        <div className="mt-5">
          <ApiKeyForm
            compact
            onUpdated={() => {
              window.dispatchEvent(new Event("contexta:usage-changed"));
            }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
