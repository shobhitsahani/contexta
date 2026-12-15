import {
  API_ROUTES,
  type TavilyKeyStatus,
  type WebSearchUsage,
} from "@contexta/shared";
import { apiRequest } from "./client";

export const webSearchApi = {
  getUsage: (): Promise<WebSearchUsage> =>
    apiRequest(API_ROUTES.webSearch.usage, { method: "GET" }),
  getKey: (): Promise<TavilyKeyStatus> =>
    apiRequest(API_ROUTES.settings.webSearchKey, { method: "GET" }),
  setKey: (apiKey: string): Promise<TavilyKeyStatus> =>
    apiRequest(API_ROUTES.settings.webSearchKey, {
      method: "PUT",
      body: JSON.stringify({ apiKey }),
    }),
  deleteKey: (): Promise<void> =>
    apiRequest(API_ROUTES.settings.webSearchKey, { method: "DELETE" }),
};
