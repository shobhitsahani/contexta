import { API_ROUTES, type Bookmark } from "@contexta/shared";
import { apiRequest } from "./client";

export interface CreateBookmarkBody {
  name: string;
  description?: string;
  chatId?: string;
}

export interface UpdateBookmarkBody {
  name?: string;
  description?: string;
  position?: number;
}

export const bookmarksApi = {
  list: async (options?: { signal?: AbortSignal }): Promise<Bookmark[]> => {
    const res = await apiRequest<{ bookmarks: Bookmark[] } | Bookmark[]>(
      API_ROUTES.bookmarks.list,
      { method: "GET", signal: options?.signal },
    );
    return Array.isArray(res) ? res : res.bookmarks ?? [];
  },
  create: (data: CreateBookmarkBody): Promise<Bookmark> =>
    apiRequest(API_ROUTES.bookmarks.list, {
      method: "POST",
      body: JSON.stringify(data),
    }),
  update: (id: string, data: UpdateBookmarkBody): Promise<Bookmark> =>
    apiRequest(API_ROUTES.bookmarks.byId(id), {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  remove: (id: string): Promise<void> =>
    apiRequest(API_ROUTES.bookmarks.byId(id), { method: "DELETE" }),
  setChatBookmarks: (
    chatId: string,
    bookmarkIds: string[],
  ): Promise<{ bookmarkIds: string[] }> =>
    apiRequest(API_ROUTES.chats.bookmarks(chatId), {
      method: "PUT",
      body: JSON.stringify({ bookmarkIds }),
    }),
};
