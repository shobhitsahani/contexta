export { authApi } from "./auth";
export { documentsApi } from "./documents";
export { chatsApi } from "./chats";
export { bookmarksApi, type CreateBookmarkBody, type UpdateBookmarkBody } from "./bookmarks";
export { messagesApi, type MessageSendOptions } from "./messages";
export { settingsApi } from "./settings";
export { usageApi } from "./usage";
export { accountApi, type DeleteAccountInput } from "./account";
export { demoApi, type DemoSession, type DemoHistoryMessage } from "./demo";
export { voiceApi } from "./voice";
export { webSearchApi } from "./web-search";
export type { AppError } from "@/lib/types";
export {
  apiRequest,
  streamEvents,
  isWaking,
  markWaking,
  resolveUrl,
} from "./client";
