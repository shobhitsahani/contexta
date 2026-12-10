import { type Document, type DocumentStatus } from "@contexta/shared";
import { type AnalyzingStep } from "@/components/analyzing-card";
import { type BriefData } from "@/components/brief-panel";
import { documentsApi } from "@/lib/api";
import { buildBriefFromDocument } from "@/lib/brief-helpers";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isPersistedUuid(id: string): boolean {
  return UUID_PATTERN.test(id);
}

export function stepFromDocumentStatus(status: DocumentStatus): AnalyzingStep {
  if (status === "processing" || status === "embedding") {
    return "analyzing";
  }
  return "reading";
}

export async function fetchOrGenerateBrief(doc: Document): Promise<BriefData> {
  if (isPersistedUuid(doc.id) && doc.status === "ready") {
    try {
      const summary = await documentsApi.summary(doc.id);
      return buildBriefFromDocument(doc, summary);
    } catch (error) {
      const err = error as { status?: number; code?: string } | null;
      if (err?.status === 404 || err?.code === "NOT_FOUND") {
        try {
          const generated = await documentsApi.generateSummary(doc.id);
          return buildBriefFromDocument(doc, generated);
        } catch {
          // Fall back to metadata brief when summary generation is unavailable.
        }
      }
    }
  }
  return buildBriefFromDocument(doc);
}

export function classifyUploadError(error: unknown): {
  kind: "privacy" | "http" | "offline";
  message: string;
} {
  const err = error as { code?: string; status?: number; message?: string } | null;
  if (err?.code === "PRIVACY_ACK_REQUIRED") {
    return {
      kind: "privacy",
      message: "Please accept the privacy notice before uploading.",
    };
  }
  if (typeof err?.status === "number" && err.status > 0) {
    if (err.status === 401 || err.code === "UNAUTHORIZED") {
      return {
        kind: "http",
        message: "Please sign in to upload documents.",
      };
    }
    return {
      kind: "http",
      message: err.message || "Failed to upload document.",
    };
  }
  return {
    kind: "offline",
    message: err?.message || "Server unavailable.",
  };
}

export function pollDocumentUntilDone(options: {
  id: string;
  timerRef: { current: ReturnType<typeof setInterval> | null };
  onUpdate: (doc: Document) => void;
  onReady: (doc: Document) => void;
  onFailed: (message: string) => void;
}): Promise<"ready" | "failed" | "error"> {
  const { id, timerRef, onUpdate, onReady, onFailed } = options;
  if (timerRef.current) clearInterval(timerRef.current);

  return new Promise((resolve) => {
    let consecutiveErrors = 0;
    let inFlight = false;
    let settled = false;

    const finish = (outcome: "ready" | "failed" | "error") => {
      if (settled) return;
      settled = true;
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      resolve(outcome);
    };

    const tick = async () => {
      if (inFlight || settled) return;
      inFlight = true;
      try {
        const updated = await documentsApi.get(id);
        consecutiveErrors = 0;
        onUpdate(updated);
        if (updated.status === "ready") {
          finish("ready");
          onReady(updated);
        } else if (updated.status === "failed") {
          const msg = updated.error || "Failed to process document.";
          finish("failed");
          onFailed(msg);
        }
      } catch (error) {
        const err = error as { status?: number; message?: string } | null;
        consecutiveErrors += 1;
        const fatal =
          err?.status === 401 ||
          err?.status === 403 ||
          err?.status === 404 ||
          consecutiveErrors >= 5;
        if (fatal) {
          const msg =
            err?.status === 401
              ? "Your session expired. Please sign in again."
              : err?.message || "Lost connection while processing document.";
          finish("error");
          onFailed(msg);
        }
      } finally {
        inFlight = false;
      }
    };

    timerRef.current = setInterval(() => {
      void tick();
    }, 2000);
  });
}
