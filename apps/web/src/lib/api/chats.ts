import { API_ROUTES } from "@contexta/shared";
import { apiRequest } from "./client";
import type { AppChat, CreateChatInput, UpdateChatInput } from "@/lib/types";

interface ChatListResponse {
  chats: AppChat[];
  nextCursor?: string | null;
}

export const chatsApi = {
  list: async (options?: { signal?: AbortSignal }): Promise<AppChat[]> => {
    const res = await apiRequest<ChatListResponse | AppChat[]>(
      API_ROUTES.chats.list,
      { method: "GET", signal: options?.signal },
    );
    // Phase 9 changed the response to { chats, nextCursor }. Keep accepting
    // the older array shape so a stale API deployment does not blank the UI.
    return Array.isArray(res) ? res : res.chats ?? [];
  },
  get: (id: string): Promise<AppChat> =>
    apiRequest(API_ROUTES.chats.byId(id), { method: "GET" }),
  create: (data: CreateChatInput): Promise<AppChat> =>
    apiRequest(API_ROUTES.chats.list, {
      method: "POST",
      body: JSON.stringify(data),
    }),
  patch: (id: string, data: UpdateChatInput): Promise<AppChat> =>
    apiRequest(API_ROUTES.chats.byId(id), {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  remove: (id: string): Promise<void> =>
    apiRequest(API_ROUTES.chats.byId(id), { method: "DELETE" }),
  addDocuments: (id: string, documentIds: string[]): Promise<{ documentIds: string[] }> =>
    apiRequest(API_ROUTES.chats.documents(id), {
      method: "POST",
      body: JSON.stringify({ documentIds }),
    }),
  removeDocument: (id: string, documentId: string): Promise<void> =>
    apiRequest(API_ROUTES.chats.document(id, documentId), { method: "DELETE" }),
};
