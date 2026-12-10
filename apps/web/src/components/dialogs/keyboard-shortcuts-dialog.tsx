"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useUi } from "@/components/ui-context";

const SHORTCUTS: Array<{ keys: string[]; label: string }> = [
  { keys: ["Ctrl", "K"], label: "Search chats" },
  { keys: ["Ctrl", "Shift", "O"], label: "New chat" },
  { keys: ["Ctrl", "B"], label: "Toggle sidebar" },
  { keys: ["Ctrl", "Shift", "D"], label: "Toggle documents panel" },
  { keys: ["/"], label: "Focus the message box" },
  { keys: ["Esc"], label: "Close dialogs and panels" },
];

export function KeyboardShortcutsDialog() {
  const { shortcutsOpen, setShortcutsOpen } = useUi();

  return (
    <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>
            On a Mac, use ⌘ instead of Ctrl.
          </DialogDescription>
        </DialogHeader>
        <dl className="mt-5 space-y-1.5">
          {SHORTCUTS.map((shortcut) => (
            <div
              key={shortcut.label}
              className="flex items-center justify-between gap-4 rounded-[8px] px-1 py-1.5"
            >
              <dt className="text-[13.5px] text-[var(--text)]">{shortcut.label}</dt>
              <dd className="flex shrink-0 items-center gap-1">
                {shortcut.keys.map((key) => (
                  <kbd
                    key={key}
                    className="rounded-[5px] border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 font-sans text-[11px] text-[var(--text-muted)]"
                  >
                    {key}
                  </kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
