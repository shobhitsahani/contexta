import { API_ROUTES, type Source, type StreamEvent } from "@contexta/shared";
import { apiRequest, streamEvents } from "./client";

export interface MessageSendOptions {
  onEvent: (event: StreamEvent) => void;
  onDone: () => void;
  onError: (err: unknown) => void;
  signal?: AbortSignal;
}

async function streamMessage(
  path: string,
  body: object | undefined,
  opts: MessageSendOptions,
): Promise<void> {
  const controller = new AbortController();
  if (opts.signal) {
    opts.signal.addEventListener("abort", () => controller.abort(), {
      once: true,
    });
  }
  try {
    for await (const event of streamEvents(path, {
      method: "POST",
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    })) {
      opts.onEvent(event as StreamEvent);
      if ((event as { type?: string }).type === "done") {
        opts.onDone();
        return;
      }
    }
  } catch (err) {
    opts.onError(err);
  }
}

export const messagesApi = {
  send: (
    chatId: string,
    body: { content: string },
    opts: MessageSendOptions,
  ): Promise<void> => {
    void streamMessage(API_ROUTES.chats.messages(chatId), body, opts);
    return Promise.resolve();
  },
  /**
   * Phase 7: runs only after the user clicks "Search the web" on a
   * not-in-document answer. The API charges one extra question.
   */
  webSearch: (
    messageId: string,
    opts: MessageSendOptions,
  ): Promise<void> => {
    void streamMessage(API_ROUTES.messages.webSearch(messageId), undefined, opts);
    return Promise.resolve();
  },
  /**
   * Direct chat web search triggered when the user explicitly writes "use the web"
   * rather than waiting on a NOT_IN_DOC button click.
   */
  chatWebSearch: (
    chatId: string,
    body: { content: string; query?: string },
    opts: MessageSendOptions,
  ): Promise<void> => {
    void streamMessage(API_ROUTES.chats.webSearch(chatId), body, opts);
    return Promise.resolve();
  },
  history: (chatId: string): Promise<{ messages: unknown[] }> =>
    apiRequest(API_ROUTES.chats.messages(chatId), { method: "GET" }),
};

export type { Source };
