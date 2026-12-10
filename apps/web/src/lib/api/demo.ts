import { API_ROUTES, type Source, type StreamEvent } from "@contexta/shared";
import { apiRequest, streamEvents } from "./client";

export interface DemoHistoryMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources: Source[] | null;
  createdAt: string;
}

export interface DemoSession {
  anonId: string;
  document?: { id: string; name: string; pageCount?: number; text?: string };
  messages: DemoHistoryMessage[];
  demoQuestionsRemaining: number;
  demoQuestionsCap: number;
}

export interface DemoStreamOptions {
  onEvent: (event: StreamEvent) => void;
  onDone: () => void;
  onError: (err: unknown) => void;
  signal?: AbortSignal;
}

export const demoApi = {
  /** Creates or refreshes the signed demo cookie. */
  start: (): Promise<DemoSession> =>
    apiRequest(API_ROUTES.demo.session, { method: "POST", body: "{}" }),
  session: (): Promise<DemoSession> =>
    apiRequest(API_ROUTES.demo.session, { method: "GET" }),
  reset: (): Promise<void> =>
    apiRequest(API_ROUTES.demo.session, { method: "DELETE" }),
  send: (
    content: string,
    opts: DemoStreamOptions,
  ): Promise<void> => {
    void (async () => {
      const controller = new AbortController();
      if (opts.signal) {
        opts.signal.addEventListener("abort", () => controller.abort(), {
          once: true,
        });
      }
      try {
        for await (const event of streamEvents(API_ROUTES.demo.messages, {
          method: "POST",
          body: JSON.stringify({ content }),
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
    })();
    return Promise.resolve();
  },
};

export type { Source };
