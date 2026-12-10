"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useUi } from "@/components/ui-context";
import { KeyRound } from "lucide-react";

export function OutOfQuestionsDialog() {
  const { outOfQuestionsOpen, setOutOfQuestionsOpen, setApiKeyOpen } = useUi();

  return (
    <Dialog open={outOfQuestionsOpen} onOpenChange={setOutOfQuestionsOpen}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <span
            aria-hidden="true"
            className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)]"
          >
            <KeyRound className="h-5 w-5" strokeWidth={1.75} />
          </span>
          <DialogTitle>You have used your free questions</DialogTitle>
          <DialogDescription>
            Add your own API key to keep chatting. Your documents and chats stay right here.
          </DialogDescription>
        </DialogHeader>
        <div className="mt-6 flex flex-col gap-2">
          <Button
            onClick={() => {
              setOutOfQuestionsOpen(false);
              setApiKeyOpen(true);
            }}
          >
            Add your own key
          </Button>
          <Button variant="quiet" onClick={() => setOutOfQuestionsOpen(false)}>
            Not now
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
