import {
  API_ROUTES,
  type Document,
  type DocumentSummary,
  type UploadResponse,
} from "@contexta/shared";
import { apiRequest } from "./client";

export const documentsApi = {
  list: (options?: { signal?: AbortSignal }): Promise<Document[]> =>
    apiRequest(API_ROUTES.documents.list, { method: "GET", signal: options?.signal }),
  // Polling endpoint: never serve from HTTP cache / ETag (304s would look
  // like errors and stale statuses would hide ingestion progress).
  get: (id: string): Promise<Document> =>
    apiRequest(API_ROUTES.documents.byId(id), { method: "GET", cache: "no-store" }),
  remove: (id: string): Promise<void> =>
    apiRequest(API_ROUTES.documents.byId(id), { method: "DELETE" }),
  upload: (file: File): Promise<UploadResponse> => {
    const form = new FormData();
    form.append("file", file);
    return apiRequest(API_ROUTES.documents.list, {
      method: "POST",
      body: form,
    }) as Promise<UploadResponse>;
  },
  summary: (id: string): Promise<DocumentSummary> =>
    apiRequest(API_ROUTES.documents.summary(id), { method: "GET" }),
  generateSummary: (id: string): Promise<DocumentSummary> =>
    apiRequest(API_ROUTES.documents.summary(id), { method: "POST" }),
};
