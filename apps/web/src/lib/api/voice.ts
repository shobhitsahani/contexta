import {
  API_ROUTES,
  type VoiceKeyStatus,
  type VoiceTokenResponse,
  type VoiceUsage,
} from "@contexta/shared";
import { apiRequest } from "./client";

export const voiceApi = {
  getUsage: (): Promise<VoiceUsage> =>
    apiRequest(API_ROUTES.voice.usage, { method: "GET" }),
  getToken: (): Promise<VoiceTokenResponse> =>
    apiRequest(API_ROUTES.voice.token, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  recordUsage: (secondsUsed: number): Promise<VoiceUsage> =>
    apiRequest(API_ROUTES.voice.usage, {
      method: "POST",
      body: JSON.stringify({ secondsUsed }),
    }),
  getKey: (): Promise<VoiceKeyStatus> =>
    apiRequest(API_ROUTES.settings.voiceKey, { method: "GET" }),
  setKey: (apiKey: string): Promise<VoiceKeyStatus> =>
    apiRequest(API_ROUTES.settings.voiceKey, {
      method: "PUT",
      body: JSON.stringify({ apiKey }),
    }),
  deleteKey: (): Promise<void> =>
    apiRequest(API_ROUTES.settings.voiceKey, { method: "DELETE" }),
};
