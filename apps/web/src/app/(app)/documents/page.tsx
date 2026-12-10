"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, FileText, Plus, Trash2 } from "lucide-react";
import { type Document } from "@contexta/shared";
import { toast } from "sonner";
import { useApp } from "@/context/app-context";
import { Button } from "@/components/ui/button";
import { DocumentsSkeleton } from "@/components/chat/skeletons";
import { statusLabel } from "@/components/documents/documents-panel";
import { DocumentTextDrawer } from "@/components/documents/document-text-drawer";
import { formatFileSize, formatPageCount } from "@/lib/format";
import { getLocalDocumentChunks } from "@/lib/local-doc-index";
import { cn } from "@/lib/utils";

export default function DocumentsPage() {
  const { documents, documentsLoading, removeDocument } = useApp();
  const [textDocument, setTextDocument] = React.useState<Document | null>(null);
  const [textValue, setTextValue] = React.useState("");

  const openText = (doc: Document) => {
    setTextDocument(doc);
    setTextValue(
      getLocalDocumentChunks(doc.id)
        .map((chunk) => chunk.content)
        .join("\n\n"),
    );
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
        <div className="flex items-center justify-between gap-3">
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
                Documents
              </h1>
              <p className="text-[13px] text-[var(--text-muted)]">
                Everything you have uploaded. Attach them to a chat from its documents panel.
              </p>
            </div>
          </div>
          <Link
            href="/dashboard"
            className="ring-focus inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-[10px] border border-[var(--border)] bg-transparent px-4 py-2 text-[14px] font-medium text-[var(--text)] transition-colors duration-150 hover:bg-[var(--surface-2)]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">New chat</span>
          </Link>
        </div>

        <div className="mt-7">
          {documentsLoading && documents.length === 0 ? (
            <DocumentsSkeleton />
          ) : documents.length === 0 ? (
            <div className="rounded-[12px] border border-dashed border-[var(--border)] bg-[var(--surface)] p-8 text-center">
              <FileText
                className="mx-auto h-6 w-6 text-[var(--text-muted)]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <p className="mt-3 text-[14px] text-[var(--text)]">No documents yet.</p>
              <p className="mt-1 text-[13px] text-[var(--text-muted)]">
                Open a chat and use the paperclip to add a PDF, DOCX or TXT file.
              </p>
              <Link
                href="/dashboard"
                className="ring-focus mt-4 inline-flex min-h-[40px] items-center justify-center rounded-[10px] bg-[var(--accent-strong)] px-4 py-2 text-[14px] font-medium text-white transition-colors duration-150 hover:bg-[#6d28d9]"
              >
                Go to chats
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--border)] overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--surface)]">
              {documents.map((doc) => {
                const status = statusLabel(doc.status);
                return (
                  <li key={doc.id} className="flex items-center gap-3 px-4 py-3">
                    <span
                      aria-hidden="true"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                    >
                      <FileText className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-medium text-[var(--text)]">
                        {doc.name}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px] text-[var(--text-muted)]">
                        <span>{formatFileSize(doc.sizeBytes)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatPageCount(doc)}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={cn(
                            status.tone === "ok" && "text-[var(--success)]",
                            status.tone === "bad" && "text-[var(--danger-text)]",
                          )}
                        >
                          {status.text}
                        </span>
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => openText(doc)}
                        aria-label={`View text of ${doc.name}`}
                      >
                        View text
                      </Button>
                      <button
                        type="button"
                        aria-label={`Remove ${doc.name}`}
                        onClick={() => {
                          removeDocument(doc.id);
                          toast.success(`"${doc.name}" removed`);
                        }}
                        className="ring-focus inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger-text)]"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      <DocumentTextDrawer
        document={textDocument}
        text={textValue}
        loading={false}
        onClose={() => setTextDocument(null)}
      />
    </div>
  );
}
