import { API_ROUTES } from "@contexta/shared";
import type {
  LlmKey,
  LlmKeyRequest,
} from "@contexta/shared";
import { apiRequest } from "./client";
import type { Provider, ProviderKeyBody } from "@/lib/types";

export const settingsApi = {
  setProviderKey: (data: ProviderKeyBody): Promise<void> =>
    apiRequest(API_ROUTES.settings.providerKey, {
      method: "PUT",
      body: JSON.stringify(data),
    }),
  deleteProviderKey: (provider: Provider): Promise<void> =>
    apiRequest(`${API_ROUTES.settings.providerKey}?provider=${encodeURIComponent(provider)}`, {
      method: "DELETE",
    }),
  listProviderKeys: (): Promise<ProviderKeyBody[]> =>
    apiRequest(API_ROUTES.settings.providerKey, { method: "GET" }),

  /** Phase 5 BYOK: one active key per user, any supported provider. */
  setLlmKey: (data: LlmKeyRequest): Promise<{ key: LlmKey }> =>
    apiRequest(API_ROUTES.settings.llmKey, {
      method: "PUT",
      body: JSON.stringify(data),
    }),
  testLlmKey: (data: LlmKeyRequest): Promise<{ ok: boolean }> =>
    apiRequest(API_ROUTES.settings.llmKeyTest, {
      method: "POST",
      body: JSON.stringify(data),
    }),
  getLlmKey: (): Promise<{
    keys: LlmKey[];
    suggestions: Record<string, string[]>;
  }> => apiRequest(API_ROUTES.settings.llmKey, { method: "GET" }),
  deleteLlmKey: (): Promise<void> =>
    apiRequest(API_ROUTES.settings.llmKey, { method: "DELETE" }),
  listModels: (provider: string): Promise<{ models: string[] }> =>
    apiRequest(
      `${API_ROUTES.settings.llmModels}?provider=${encodeURIComponent(provider)}`,
      { method: "GET" },
    ),
};
