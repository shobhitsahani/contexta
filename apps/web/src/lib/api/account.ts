import { API_ROUTES } from "@contexta/shared";
import { apiRequest, resolveUrl } from "./client";

export interface DeleteAccountInput {
  password?: string;
  confirm?: string;
}

export interface MeResponse {
  user: {
    id: string;
    email: string;
    name: string | null;
    emailVerified: boolean;
    privacyConsentAt: string | null;
    privacyVersion: string | null;
  };
  privacy: { version: string; text: string };
}

export const accountApi = {
  me: (init?: { signal?: AbortSignal }): Promise<MeResponse> =>
    apiRequest(API_ROUTES.account.me, { method: "GET", signal: init?.signal }),

  privacyAck: (version?: string): Promise<{
    privacyConsentAt: string | null;
    privacyVersion: string | null;
    noticeVersion: string;
  }> =>
    apiRequest(API_ROUTES.account.privacyAck, {
      method: "POST",
      body: JSON.stringify(version ? { version } : {}),
    }),

  /**
   * Phase 9: downloads the account export as a JSON file. The endpoint
   * answers with a file, so it cannot go through the JSON helper.
   */
  async exportData(): Promise<Blob> {
    const res = await fetch(resolveUrl(API_ROUTES.account.export), {
      method: "GET",
      headers: { Accept: "application/json" },
      credentials: "include",
    });
    if (!res.ok) {
      let message = "Could not export your data.";
      try {
        const body = (await res.json()) as { error?: { message?: string } };
        if (body?.error?.message) message = body.error.message;
      } catch {
        // keep the generic message
      }
      throw new Error(message);
    }
    return res.blob();
  },

  deleteAccount: (body: DeleteAccountInput): Promise<void> =>
    apiRequest(API_ROUTES.account.delete, {
      method: "DELETE",
      body: JSON.stringify(body),
    }),
};
