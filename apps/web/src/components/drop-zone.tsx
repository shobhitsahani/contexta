"use client";

import * as React from "react";
import { UploadCloud, AlertCircle, FileUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

import { validateDocumentFile } from "@/lib/file-validation";
export { ACCEPTED_EXTENSIONS, MAX_FILE_SIZE_BYTES, validateDocumentFile } from "@/lib/file-validation";

interface DropZoneProps {
  onFileSelect: (file: File) => void;
  /** Phase 10: upload several files in one go. Takes precedence over onFileSelect. */
  onFilesSelect?: (files: File[]) => void;
  multiple?: boolean;
  disabled?: boolean;
  error?: string | null;
  onClearError?: () => void;
  compact?: boolean;
  className?: string;
}

export function DropZone({
  onFileSelect,
  onFilesSelect,
  multiple = false,
  disabled = false,
  error,
  onClearError,
  compact = false,
  className,
}: DropZoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = React.useState(false);
  const [localError, setLocalError] = React.useState<string | null>(null);

  const activeError = error ?? localError;

  const handleFiles = (files: FileList | File[] | undefined) => {
    if (!files || disabled) return;
    const list = Array.from(files);
    if (list.length === 0) return;
    const valid: File[] = [];
    for (const file of list) {
      const validationError = validateDocumentFile(file);
      if (validationError) {
        setLocalError(validationError);
        return;
      }
      valid.push(file);
    }
    setLocalError(null);
    onClearError?.();
    if (multiple && onFilesSelect) {
      onFilesSelect(valid);
    } else {
      const first = valid[0];
      if (first) onFileSelect(first);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!disabled) setDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    handleFiles(e.dataTransfer.files);
  };

  const openFilePicker = () => {
    if (!disabled) {
      inputRef.current?.click();
    }
  };

  return (
    <div className={cn("w-full", className)}>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-label="Upload a PDF, DOCX, or TXT document"
        aria-disabled={disabled}
        onClick={openFilePicker}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openFilePicker();
          }
        }}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={cn(
          "group relative flex flex-col items-center justify-center text-center rounded-[24px] border border-dashed transition-[border-color,background-color,transform] duration-200 ease-apple cursor-pointer select-none",
          compact ? "px-6 py-8" : "px-8 py-14 sm:py-16",
          dragging
            ? "border-[var(--accent)] bg-[var(--accent-tint)] scale-[1.01]"
            : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)]/60 hover:bg-[var(--bg-secondary)]/50",
          disabled && "opacity-55 cursor-not-allowed",
        )}
      >
        <input
          ref={inputRef}
          type="file"
          multiple={multiple}
          accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
          className="sr-only"
          onChange={(e) => {
            handleFiles(e.target.files ?? undefined);
            e.target.value = "";
          }}
          disabled={disabled}
        />

        <div
          className={cn(
            "mb-4 flex items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--accent)] transition-transform duration-200 ease-apple group-hover:scale-[1.04]",
            compact ? "h-12 w-12" : "h-14 w-14",
          )}
        >
          {dragging ? (
            <FileUp className="h-6 w-6" strokeWidth={1.5} />
          ) : (
            <UploadCloud className="h-6 w-6" strokeWidth={1.5} />
          )}
        </div>

        <p className="text-[17px] font-semibold tracking-tight text-[var(--text-primary)]">
          {dragging ? "Release to analyze document" : "Drop your document here, or click to browse"}
        </p>

        <p className="mt-1.5 text-[13px] text-[var(--text-secondary)]">
          PDF, DOCX, or TXT &middot; Up to 10 MB
        </p>

        {!compact && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            tabIndex={-1}
            className="mt-5 pointer-events-none"
          >
            Choose File
          </Button>
        )}
      </div>

      {activeError && (
        <div
          role="alert"
          className="mt-3 flex items-start justify-between gap-3 rounded-[14px] border border-[var(--danger)]/25 bg-[var(--danger)]/8 px-4 py-3 text-[13px] text-[var(--danger-text)] animate-fade-up"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.5} />
            <div>
              <p className="font-medium">{activeError}</p>
              <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                Tip: Export scanned PDFs with selectable text or try a smaller file under 10 MB.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setLocalError(null);
              onClearError?.();
            }}
            className="shrink-0 text-[12px] font-medium underline underline-offset-2 hover:opacity-80"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
