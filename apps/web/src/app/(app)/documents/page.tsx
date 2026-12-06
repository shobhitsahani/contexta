"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { type Document } from "@contexta/shared";
import { documentsApi, accountApi, usageApi } from "@/lib/api";
import { useApp } from "@/context/app-context";
import { buildBriefFromDocument } from "@/lib/brief-helpers";
import { extractTextFromFile, saveLocalDocumentIndex } from "@/lib/local-doc-index";
import { DropZone } from "@/components/drop-zone";
import { AnalyzingCard, formatFileSize, type AnalyzingStep } from "@/components/analyzing-card";
import { BriefPanel, type BriefData } from "@/components/brief-panel";
import { PrivacyDialog } from "@/components/privacy-dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  FileText,
  Trash2,
  MessageSquare,
  Search,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export default function DocumentsPage() {
  const router = useRouter();
  const {
    documents,
    addDocument,
    updateDocumentStatus,
    removeDocument,
    createChat,
    simulateIngestion,
  } = useApp();

  const [searchQuery, setSearchQuery] = React.useState("");
  const [selectedDocId, setSelectedDocId] = React.useState<string | null>(
    documents[0]?.id || null,
  );
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [analyzingDoc, setAnalyzingDoc] = React.useState<{
    id: string;
    name: string;
    sizeBytes: number;
    step: AnalyzingStep;
  } | null>(null);
  const [briefData, setBriefData] = React.useState<BriefData | null>(null);
  const [briefLoading, setBriefLoading] = React.useState(false);
  const [docToDelete, setDocToDelete] = React.useState<Document | null>(null);
  const pollTimerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const [privacyOpen, setPrivacyOpen] = React.useState(false);
  const privacyConsentRef = React.useRef<boolean | null>(null);
  const pendingFilesRef = React.useRef<File[] | null>(null);

  const selectedDoc = documents.find((d) => d.id === selectedDocId) || documents[0] || null;
  const filteredDocs = documents.filter((d) =>
    d.name.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  React.useEffect(() => {
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, []);

  React.useEffect(() => {
    if (!selectedDoc) {
      setBriefData(null);
      return;
    }
    let cancelled = false;
    setBriefLoading(true);
    documentsApi
      .summary(selectedDoc.id)
      .then((res) => {
        if (!cancelled) {
          const maybeSummary =
            res && typeof res.summary === "object" && res.summary !== null
              ? (res.summary as import("@/lib/types").DocumentSummary)
              : null;
          setBriefData(buildBriefFromDocument(selectedDoc, maybeSummary));
        }
      })
      .catch(() => {
        if (!cancelled) setBriefData(buildBriefFromDocument(selectedDoc));
      })
      .finally(() => {
        if (!cancelled) setBriefLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedDoc?.id, selectedDoc?.status]);

  const handleFileUpload = async (file: File): Promise<string | null> => {
    setUploadError(null);
    const tempId = `doc-${Date.now()}`;
    const ext = file.name.split(".").pop()?.toLowerCase();

    const newDoc: Document = {
      id: tempId,
      userId: null,
      name: file.name,
      mime: file.type || (ext === "pdf" ? "application/pdf" : "text/plain"),
      sizeBytes: file.size,
      status: "queued",
      pageCount: ext === "pdf" ? 8 : 1,
      isDemo: false,
      summaryStatus: "ready",
      createdAt: new Date().toISOString(),
    };

    addDocument(newDoc);
    setSelectedDocId(tempId);
    setAnalyzingDoc({
      id: tempId,
      name: file.name,
      sizeBytes: file.size,
      step: "uploading",
    });

    const extractedTextPromise = extractTextFromFile(file);

    try {
      const created = await documentsApi.upload(file);
      const realId = created.id || tempId;
      const extractedText = await extractedTextPromise;
      if (extractedText) {
        saveLocalDocumentIndex(realId, extractedText);
      }
      setAnalyzingDoc({
        id: realId,
        name: file.name,
        sizeBytes: file.size,
        step: "reading",
      });

      await new Promise<void>((resolve) => {
        if (pollTimerRef.current) clearInterval(pollTimerRef.current);
        pollTimerRef.current = setInterval(async () => {
          try {
            const updated = await documentsApi.get(realId);
            updateDocumentStatus(realId, updated.status, updated.error);
            if (updated.status === "parsing") {
              setAnalyzingDoc((prev) => (prev ? { ...prev, step: "reading" } : null));
            } else if (updated.status === "embedding") {
              setAnalyzingDoc((prev) => (prev ? { ...prev, step: "analyzing" } : null));
            } else if (updated.status === "ready") {
              if (pollTimerRef.current) clearInterval(pollTimerRef.current);
              setAnalyzingDoc(null);
              setSelectedDocId(realId);
              toast.success(`"${file.name}" is ready`);
              resolve();
            } else if (updated.status === "failed") {
              if (pollTimerRef.current) clearInterval(pollTimerRef.current);
              setAnalyzingDoc(null);
              setUploadError(updated.error || "Failed to process document.");
              resolve();
            }
          } catch {
            // A transient network error while polling is not fatal.
          }
        }, 2000);
      });
      return realId;
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      if (code === "PRIVACY_ACK_REQUIRED") {
        setAnalyzingDoc(null);
        setUploadError("Please accept the privacy notice before uploading.");
        privacyConsentRef.current = false;
        pendingFilesRef.current = [file];
        setPrivacyOpen(true);
        return null;
      }
      const extractedText = await extractedTextPromise;
      if (extractedText) {
        saveLocalDocumentIndex(tempId, extractedText);
      }
      setAnalyzingDoc({
        id: tempId,
        name: file.name,
        sizeBytes: file.size,
        step: "reading",
      });
      setTimeout(() => {
        setAnalyzingDoc((prev) => (prev ? { ...prev, step: "analyzing" } : null));
      }, 1800);
      await simulateIngestion(tempId);
      setAnalyzingDoc(null);
      toast.success(`"${file.name}" indexed`);
      return tempId;
    }
  };

  const queueUploads = async (files: File[]) => {
    for (const file of files) {
      await handleFileUpload(file);
    }
  };

  /** Phase 10: gate uploads on the privacy acknowledgement for free-tier users. */
  const requestUploads = async (files: File[]) => {
    if (files.length === 0) return;
    if (privacyConsentRef.current === null) {
      try {
        const me = await accountApi.me();
        let hasOwnKey = false;
        if (!me.user.privacyConsentAt) {
          try {
            hasOwnKey = (await usageApi.get()).hasOwnKey;
          } catch {
            // Fall back to asking.
          }
        }
        privacyConsentRef.current = Boolean(me.user.privacyConsentAt) || hasOwnKey;
      } catch {
        privacyConsentRef.current = true;
      }
    }
    if (!privacyConsentRef.current) {
      pendingFilesRef.current = files;
      setPrivacyOpen(true);
      return;
    }
    await queueUploads(files);
  };

  const handleOpenInChat = (doc: Document) => {
    const newChatId = createChat(doc.name.replace(/\.(pdf|docx|txt)$/i, ""), [doc.id]);
    router.push(`/dashboard/${newChatId}`);
  };

  const confirmDelete = () => {
    if (!docToDelete) return;
    removeDocument(docToDelete.id);
    if (selectedDocId === docToDelete.id) setSelectedDocId(null);
    toast.success(`Removed "${docToDelete.name}"`);
    setDocToDelete(null);
  };

  const statusBadge = (status: Document["status"]) => {
    if (status === "ready") return <Badge variant="success">Ready</Badge>;
    if (status === "failed") return <Badge variant="danger">Failed</Badge>;
    return <Badge variant="accent">Analyzing</Badge>;
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-[1080px] space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Documents
            </h1>
            <p className="mt-1 text-[15px] text-[var(--text-secondary)]">
              Upload PDF, DOCX, or TXT files to generate briefs and grounded chat context.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-tertiary)]"
              strokeWidth={1.5}
            />
            <Input
              aria-label="Search documents"
              placeholder="Search files..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>
        </div>

        {/* Upload / Analyzing Hero */}
        {analyzingDoc ? (
          <AnalyzingCard
            fileName={analyzingDoc.name}
            fileSizeBytes={analyzingDoc.sizeBytes}
            step={analyzingDoc.step}
            onCancel={() => {
              if (pollTimerRef.current) clearInterval(pollTimerRef.current);
              setAnalyzingDoc(null);
            }}
          />
        ) : (
          <DropZone
            multiple
            onFileSelect={(file) => void requestUploads([file])}
            onFilesSelect={(files) => void requestUploads(files)}
            error={uploadError}
            onClearError={() => setUploadError(null)}
            compact
          />
        )}

        {/* Library + Brief Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Document List */}
          <div className="lg:col-span-5 space-y-2">
            <p className="px-1 text-[12px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
              Library ({filteredDocs.length})
            </p>

            {filteredDocs.length === 0 ? (
              <div className="rounded-[20px] border border-[var(--border)] bg-[var(--surface)] p-8 text-center">
                <p className="text-[15px] font-medium text-[var(--text-primary)]">
                  No documents found
                </p>
                <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
                  Drop a file above or clear your search filter.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {filteredDocs.map((doc) => {
                  const active = selectedDoc?.id === doc.id;
                  return (
                    <div
                      key={doc.id}
                      onClick={() => setSelectedDocId(doc.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedDocId(doc.id);
                        }
                      }}
                      className={cn(
                        "group flex items-center justify-between gap-3 rounded-[18px] border p-4 cursor-pointer transition-colors",
                        active
                          ? "border-[var(--accent)] bg-[var(--accent-tint)]"
                          : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--bg-secondary)]/60",
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--bg-secondary)] text-[var(--accent)]">
                          <FileText className="h-5 w-5" strokeWidth={1.5} />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-[14px] font-semibold text-[var(--text-primary)]">
                            {doc.name}
                          </p>
                          <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                            {formatFileSize(doc.sizeBytes)}
                            {doc.pageCount ? ` · ${doc.pageCount} pages` : ""}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {statusBadge(doc.status)}
                        <button
                          type="button"
                          aria-label={`Delete ${doc.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setDocToDelete(doc);
                          }}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-tertiary)] hover:bg-[var(--danger)]/10 hover:text-[var(--danger)] transition-colors"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Selected Document Brief + Chat CTA */}
          <div className="lg:col-span-7 space-y-4">
            {selectedDoc ? (
              <>
                {selectedDoc.status === "failed" ? (
                  <div className="rounded-[24px] border border-[var(--danger)]/25 bg-[var(--surface)] p-6 text-center">
                    <AlertCircle className="mx-auto h-7 w-7 text-[var(--danger)]" strokeWidth={1.5} />
                    <h3 className="mt-3 text-[17px] font-semibold">Analysis failed</h3>
                    <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
                      {selectedDoc.error || "Could not extract text from this document."}
                    </p>
                  </div>
                ) : (
                  briefData && (
                    <div className="space-y-4">
                      <BriefPanel brief={briefData} loading={briefLoading} />
                      <div className="flex justify-end">
                        <Button
                          type="button"
                          onClick={() => handleOpenInChat(selectedDoc)}
                          disabled={selectedDoc.status !== "ready"}
                        >
                          <MessageSquare className="h-4 w-4" strokeWidth={1.5} />
                          <span>Chat with this document</span>
                        </Button>
                      </div>
                    </div>
                  )
                )}
              </>
            ) : (
              <div className="rounded-[24px] border border-[var(--border)] bg-[var(--surface)] p-10 text-center">
                <p className="text-[15px] font-medium text-[var(--text-primary)]">
                  Select a document to view its brief
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!docToDelete} onOpenChange={(open) => !open && setDocToDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete document?</DialogTitle>
            <DialogDescription>
              &ldquo;{docToDelete?.name}&rdquo; and its indexed chunks will be permanently removed.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setDocToDelete(null)}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={confirmDelete}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Phase 10: first-upload privacy notice */}
      <PrivacyDialog
        open={privacyOpen}
        onOpenChange={(next) => {
          setPrivacyOpen(next);
          if (!next) pendingFilesRef.current = null;
        }}
        onAccepted={() => {
          privacyConsentRef.current = true;
          const files = pendingFilesRef.current;
          pendingFilesRef.current = null;
          if (files && files.length > 0) void queueUploads(files);
        }}
      />
    </div>
  );
}
