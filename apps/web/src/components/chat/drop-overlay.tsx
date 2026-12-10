"use client";

import * as React from "react";
import { UploadCloud } from "lucide-react";

interface DropOverlayProps {
  onFiles: (files: File[]) => void;
  enabled?: boolean;
}

/** Window-level drag target. A dashed dev-purple frame and plain text. */
export function DropOverlay({ onFiles, enabled = true }: DropOverlayProps) {
  const [active, setActive] = React.useState(false);
  const depth = React.useRef(0);

  React.useEffect(() => {
    if (!enabled) return;

    const hasFiles = (event: DragEvent) =>
      Array.from(event.dataTransfer?.types ?? []).includes("Files");

    const onDragEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth.current += 1;
      setActive(true);
    };
    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    };
    const onDragLeave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setActive(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth.current = 0;
      setActive(false);
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (files.length > 0) onFiles(files);
    };

    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [enabled, onFiles]);

  if (!active) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center bg-[var(--bg)]/80 p-6 backdrop-blur-sm"
      role="status"
      aria-label="Drop files to add them"
    >
      <div className="flex w-full max-w-xl flex-col items-center justify-center gap-3 rounded-[16px] border-2 border-dashed border-[var(--accent)] bg-[var(--surface)] px-8 py-14 text-center">
        <UploadCloud className="h-8 w-8 text-[var(--accent-text)]" strokeWidth={1.5} aria-hidden="true" />
        <p className="text-[16px] font-medium text-[var(--text)]">Drop files to add them</p>
        <p className="text-[13px] text-[var(--text-muted)]">PDF, DOCX or TXT</p>
      </div>
    </div>
  );
}
