import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { accountApi } from "./api";
import { ACTIVE_USER_STORAGE_KEY } from "./storage";
import { AppError } from "./types";
import {
  SESSION_CHECK_TIMEOUT_MS,
  SLOW_SESSION_CHECK_MS,
  useSessionGuard,
} from "./session-guard";

function ProtectedProbe({
  onMount,
}: {
  onMount?: (snapshot: { chats: string | null; activeUserId: string | null }) => void;
}) {
  React.useEffect(() => {
    onMount?.({
      chats: localStorage.getItem("contexta_chats"),
      activeUserId: localStorage.getItem(ACTIVE_USER_STORAGE_KEY),
    });
  }, [onMount]);
  return React.createElement("div", { "data-status": "ready" }, "Protected");
}

function GuardHarness({
  fetchMe,
  onUnauthorized,
  onProtectedMount,
  onRetryReady,
}: {
  fetchMe: (options?: { signal?: AbortSignal }) => Promise<unknown>;
  onUnauthorized: () => void;
  onProtectedMount?: (snapshot: { chats: string | null; activeUserId: string | null }) => void;
  onRetryReady?: (retry: () => void) => void;
}) {
  const { status, isSlow, retry } = useSessionGuard(onUnauthorized, fetchMe);
  React.useEffect(() => {
    onRetryReady?.(retry);
  }, [onRetryReady, retry]);
  if (status !== "ready") {
    return React.createElement(
      "div",
      { "data-status": status, "data-slow": String(isSlow) },
      isSlow ? "Waking up the server, this can take a minute." : null,
      status === "error"
        ? React.createElement("button", { type: "button", onClick: retry }, "Retry")
        : null,
    );
  }
  return React.createElement(ProtectedProbe, { onMount: onProtectedMount });
}

describe("useSessionGuard", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    localStorage.clear();
  });

  it("clears user storage and redirects to /login when /api/me returns 401", async () => {
    localStorage.setItem(ACTIVE_USER_STORAGE_KEY, "u1");
    localStorage.setItem("contexta_chats", JSON.stringify([{ id: "c1" }]));
    localStorage.setItem("contexta-preferences", JSON.stringify({ memories: [{ id: "m1" }] }));
    localStorage.setItem("contexta-theme", "light");

    const events: string[] = [];
    const onUnauthorized = vi.fn(() => {
      events.push(`unauthorized:chats=${localStorage.getItem("contexta_chats")}`);
    });
    const fetchMe = vi.fn().mockRejectedValueOnce(
      new AppError({ code: "UNAUTHORIZED", message: "Sign in", status: 401 }),
    );

    await act(async () => {
      root.render(React.createElement(GuardHarness, { fetchMe, onUnauthorized }));
      await Promise.resolve();
    });

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(events).toEqual(["unauthorized:chats=null"]);
    expect(container.querySelector("[data-status]")?.getAttribute("data-status")).toBe("unauthenticated");
    expect(container.textContent).not.toContain("Protected");
    expect(localStorage.getItem(ACTIVE_USER_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem("contexta_chats")).toBeNull();
    expect(localStorage.getItem("contexta-preferences")).toBeNull();
    expect(localStorage.getItem("contexta-theme")).toBe("light");
  });

  it("renders protected content when /api/me succeeds and records active user id", async () => {
    const onUnauthorized = vi.fn();
    const fetchMe = vi.fn().mockResolvedValueOnce({ user: { id: "u1" } });

    await act(async () => {
      root.render(React.createElement(GuardHarness, { fetchMe, onUnauthorized }));
      await Promise.resolve();
    });

    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Protected");
    expect(localStorage.getItem(ACTIVE_USER_STORAGE_KEY)).toBe("u1");
  });

  it("clears stale user storage and saves new active user id before mounting protected content on account switch", async () => {
    localStorage.setItem(ACTIVE_USER_STORAGE_KEY, "user-old");
    localStorage.setItem("contexta_chats", JSON.stringify([{ id: "chat-old" }]));
    localStorage.setItem("contexta_documents", "[]");
    localStorage.setItem("contexta-preferences", JSON.stringify({ memories: [] }));
    localStorage.setItem("contexta-theme", "dark");

    const onUnauthorized = vi.fn();
    const onProtectedMount = vi.fn();
    const fetchMe = vi.fn().mockResolvedValueOnce({ user: { id: "user-new" } });

    await act(async () => {
      root.render(
        React.createElement(GuardHarness, {
          fetchMe,
          onUnauthorized,
          onProtectedMount,
        }),
      );
      await Promise.resolve();
    });

    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(onProtectedMount).toHaveBeenCalledWith({
      chats: null,
      activeUserId: "user-new",
    });
    expect(localStorage.getItem("contexta_chats")).toBeNull();
    expect(localStorage.getItem("contexta_documents")).toBeNull();
    expect(localStorage.getItem("contexta-preferences")).toBeNull();
    expect(localStorage.getItem("contexta-theme")).toBe("dark");
    expect(localStorage.getItem(ACTIVE_USER_STORAGE_KEY)).toBe("user-new");
  });

  it("clears legacy cached storage when active user id is missing", async () => {
    localStorage.setItem("contexta_chats", JSON.stringify([{ id: "chat-legacy" }]));
    localStorage.setItem("contexta-preferences", "{}");
    localStorage.setItem("contexta-theme", "light");

    const onUnauthorized = vi.fn();
    const onProtectedMount = vi.fn();
    const fetchMe = vi.fn().mockResolvedValueOnce({ user: { id: "user-new" } });

    await act(async () => {
      root.render(
        React.createElement(GuardHarness, {
          fetchMe,
          onUnauthorized,
          onProtectedMount,
        }),
      );
      await Promise.resolve();
    });

    expect(onProtectedMount).toHaveBeenCalledWith({
      chats: null,
      activeUserId: "user-new",
    });
    expect(localStorage.getItem("contexta_chats")).toBeNull();
    expect(localStorage.getItem("contexta-preferences")).toBeNull();
    expect(localStorage.getItem("contexta-theme")).toBe("light");
    expect(localStorage.getItem(ACTIVE_USER_STORAGE_KEY)).toBe("user-new");
  });

  it("preserves cached user storage when active user id matches /api/me", async () => {
    localStorage.setItem(ACTIVE_USER_STORAGE_KEY, "u1");
    localStorage.setItem("contexta_chats", JSON.stringify([{ id: "chat-u1" }]));
    localStorage.setItem("contexta-preferences", JSON.stringify({ kept: true }));

    const onUnauthorized = vi.fn();
    const fetchMe = vi.fn().mockResolvedValueOnce({ user: { id: "u1" } });

    await act(async () => {
      root.render(React.createElement(GuardHarness, { fetchMe, onUnauthorized }));
      await Promise.resolve();
    });

    expect(localStorage.getItem("contexta_chats")).toBe(
      JSON.stringify([{ id: "chat-u1" }]),
    );
    expect(localStorage.getItem("contexta-preferences")).toBe(
      JSON.stringify({ kept: true }),
    );
    expect(localStorage.getItem(ACTIVE_USER_STORAGE_KEY)).toBe("u1");
  });

  it("sets status to error and preserves storage when /api/me returns missing or invalid user.id", async () => {
    const invalidPayloads: Array<{ label: string; value: unknown }> = [
      { label: "empty object", value: {} },
      { label: "null payload", value: null },
      { label: "undefined payload", value: undefined },
      { label: "array payload", value: [] },
      { label: "string payload", value: "not-json" },
      { label: "user is null", value: { user: null } },
      { label: "user is empty object", value: { user: {} } },
      { label: "user is array", value: { user: [] } },
      { label: "empty user.id", value: { user: { id: "" } } },
      { label: "whitespace user.id", value: { user: { id: "   " } } },
      { label: "numeric user.id", value: { user: { id: 123 } } },
    ];

    for (const payload of invalidPayloads) {
      localStorage.clear();
      localStorage.setItem(ACTIVE_USER_STORAGE_KEY, "u1");
      localStorage.setItem("contexta_chats", "[]");
      localStorage.setItem("contexta-preferences", JSON.stringify({ kept: true }));

      const onUnauthorized = vi.fn();
      const fetchMe = vi.fn().mockResolvedValueOnce(payload.value);

      await act(async () => {
        root.render(
          React.createElement(GuardHarness, { key: payload.label, fetchMe, onUnauthorized }),
        );
        await Promise.resolve();
      });

      expect(onUnauthorized, payload.label).not.toHaveBeenCalled();
      expect(container.textContent, payload.label).not.toContain("Protected");
      expect(container.querySelector("[data-status]")?.getAttribute("data-status"), payload.label).toBe("error");
      expect(localStorage.getItem("contexta_chats"), payload.label).toBe("[]");
      expect(localStorage.getItem("contexta-preferences"), payload.label).toBe(JSON.stringify({ kept: true }));
      expect(localStorage.getItem(ACTIVE_USER_STORAGE_KEY), payload.label).toBe("u1");
    }
  });

  it("sets status to error and preserves storage on 5xx responses", async () => {
    for (const status of [500, 502, 503]) {
      localStorage.clear();
      localStorage.setItem(ACTIVE_USER_STORAGE_KEY, "u1");
      localStorage.setItem("contexta_chats", JSON.stringify([{ id: `c-${status}` }]));
      localStorage.setItem("contexta-preferences", JSON.stringify({ kept: true }));

      const onUnauthorized = vi.fn();
      const fetchMe = vi.fn().mockRejectedValueOnce(
        new AppError({ code: "INTERNAL_ERROR", message: "Server down", status }),
      );

      await act(async () => {
        root.render(
          React.createElement(GuardHarness, { key: String(status), fetchMe, onUnauthorized }),
        );
        await Promise.resolve();
      });

      expect(onUnauthorized, String(status)).not.toHaveBeenCalled();
      expect(container.textContent, String(status)).not.toContain("Protected");
      expect(container.querySelector("[data-status]")?.getAttribute("data-status"), String(status)).toBe("error");
      expect(localStorage.getItem("contexta_chats"), String(status)).toBe(JSON.stringify([{ id: `c-${status}` }]));
      expect(localStorage.getItem("contexta-preferences"), String(status)).toBe(JSON.stringify({ kept: true }));
      expect(localStorage.getItem(ACTIVE_USER_STORAGE_KEY), String(status)).toBe("u1");
    }
  });

  it("sets status to error and preserves storage on non-401 4xx responses", async () => {
    localStorage.setItem(ACTIVE_USER_STORAGE_KEY, "u1");
    localStorage.setItem("contexta_chats", "[]");

    const onUnauthorized = vi.fn();
    const fetchMe = vi.fn().mockRejectedValueOnce(
      new AppError({ code: "FORBIDDEN", message: "Forbidden", status: 403 }),
    );

    await act(async () => {
      root.render(React.createElement(GuardHarness, { fetchMe, onUnauthorized }));
      await Promise.resolve();
    });

    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain("Protected");
    expect(container.querySelector("[data-status]")?.getAttribute("data-status")).toBe("error");
    expect(localStorage.getItem("contexta_chats")).toBe("[]");
    expect(localStorage.getItem(ACTIVE_USER_STORAGE_KEY)).toBe("u1");
  });

  it("sets status to error and preserves storage on network failures", async () => {
    const errors: Array<{ label: string; error: unknown }> = [
      {
        label: "AppError status 0",
        error: new AppError({ code: "INTERNAL_ERROR", message: "Offline", status: 0 }),
      },
      {
        label: "TypeError Failed to fetch",
        error: new TypeError("Failed to fetch"),
      },
    ];

    for (const item of errors) {
      localStorage.clear();
      localStorage.setItem(ACTIVE_USER_STORAGE_KEY, "u1");
      localStorage.setItem("contexta_chats", "[]");

      const onUnauthorized = vi.fn();
      const fetchMe = vi.fn().mockRejectedValueOnce(item.error);

      await act(async () => {
        root.render(
          React.createElement(GuardHarness, { key: item.label, fetchMe, onUnauthorized }),
        );
        await Promise.resolve();
      });

      expect(onUnauthorized, item.label).not.toHaveBeenCalled();
      expect(container.textContent, item.label).not.toContain("Protected");
      expect(container.querySelector("[data-status]")?.getAttribute("data-status"), item.label).toBe("error");
      expect(localStorage.getItem("contexta_chats"), item.label).toBe("[]");
      expect(localStorage.getItem(ACTIVE_USER_STORAGE_KEY), item.label).toBe("u1");
    }
  });

  it("sets status to error and preserves storage on bad JSON", async () => {
    localStorage.setItem(ACTIVE_USER_STORAGE_KEY, "u1");
    localStorage.setItem("contexta_chats", "[]");

    const onUnauthorized = vi.fn();
    const fetchMe = vi.fn().mockRejectedValueOnce(new SyntaxError("Unexpected token < in JSON"));

    await act(async () => {
      root.render(React.createElement(GuardHarness, { fetchMe, onUnauthorized }));
      await Promise.resolve();
    });

    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain("Protected");
    expect(container.querySelector("[data-status]")?.getAttribute("data-status")).toBe("error");
    expect(localStorage.getItem("contexta_chats")).toBe("[]");
    expect(localStorage.getItem(ACTIVE_USER_STORAGE_KEY)).toBe("u1");
  });

  it("sets status to error when fetchMe throws synchronously", async () => {
    localStorage.setItem(ACTIVE_USER_STORAGE_KEY, "u1");
    localStorage.setItem("contexta_chats", "[]");

    const onUnauthorized = vi.fn();
    const fetchMe = vi.fn().mockImplementationOnce(() => {
      throw new Error("sync boom");
    });

    await act(async () => {
      root.render(React.createElement(GuardHarness, { fetchMe, onUnauthorized }));
      await Promise.resolve();
    });

    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain("Protected");
    expect(container.querySelector("[data-status]")?.getAttribute("data-status")).toBe("error");
    expect(localStorage.getItem("contexta_chats")).toBe("[]");
    expect(localStorage.getItem(ACTIVE_USER_STORAGE_KEY)).toBe("u1");
  });

  it("retries after an error and mounts protected content on valid user.id", async () => {
    localStorage.setItem(ACTIVE_USER_STORAGE_KEY, "u1");
    localStorage.setItem("contexta_chats", JSON.stringify([{ id: "c1" }]));

    const onUnauthorized = vi.fn();
    const fetchMe = vi
      .fn()
      .mockRejectedValueOnce(new AppError({ code: "INTERNAL_ERROR", message: "Down", status: 503 }))
      .mockResolvedValueOnce({ user: { id: "u1" } });

    await act(async () => {
      root.render(React.createElement(GuardHarness, { fetchMe, onUnauthorized }));
      await Promise.resolve();
    });

    expect(container.querySelector("[data-status]")?.getAttribute("data-status")).toBe("error");
    expect(container.textContent).not.toContain("Protected");

    await act(async () => {
      container.querySelector("button")?.click();
      await Promise.resolve();
    });

    expect(fetchMe).toHaveBeenCalledTimes(2);
    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Protected");
    expect(localStorage.getItem("contexta_chats")).toBe(JSON.stringify([{ id: "c1" }]));
  });

  it("clears storage and calls onUnauthorized when retry returns 401", async () => {
    localStorage.setItem(ACTIVE_USER_STORAGE_KEY, "u1");
    localStorage.setItem("contexta_chats", JSON.stringify([{ id: "c1" }]));
    localStorage.setItem("contexta-theme", "dark");

    const onUnauthorized = vi.fn();
    const fetchMe = vi
      .fn()
      .mockRejectedValueOnce(new AppError({ code: "INTERNAL_ERROR", message: "Down", status: 500 }))
      .mockRejectedValueOnce(new AppError({ code: "UNAUTHORIZED", message: "Sign in", status: 401 }));

    await act(async () => {
      root.render(React.createElement(GuardHarness, { fetchMe, onUnauthorized }));
      await Promise.resolve();
    });

    expect(localStorage.getItem("contexta_chats")).toBe(JSON.stringify([{ id: "c1" }]));

    await act(async () => {
      container.querySelector("button")?.click();
      await Promise.resolve();
    });

    expect(fetchMe).toHaveBeenCalledTimes(2);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(container.querySelector("[data-status]")?.getAttribute("data-status")).toBe("unauthenticated");
    expect(localStorage.getItem("contexta_chats")).toBeNull();
    expect(localStorage.getItem(ACTIVE_USER_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem("contexta-theme")).toBe("dark");
  });

  it("ignores stale responses after retry starts a new check", async () => {
    let resolveFirst!: (value: unknown) => void;
    let rejectSecond!: (reason: unknown) => void;
    let triggerRetry!: () => void;

    const fetchMe = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectSecond = reject;
          }),
      );
    const onUnauthorized = vi.fn();

    await act(async () => {
      root.render(
        React.createElement(GuardHarness, {
          fetchMe,
          onUnauthorized,
          onRetryReady: (retry) => {
            triggerRetry = retry;
          },
        }),
      );
    });

    await act(async () => {
      triggerRetry();
    });

    await act(async () => {
      resolveFirst({ user: { id: "stale-user" } });
      await Promise.resolve();
    });

    expect(container.querySelector("[data-status]")?.getAttribute("data-status")).toBe("checking");
    expect(localStorage.getItem(ACTIVE_USER_STORAGE_KEY)).toBeNull();
    expect(container.textContent).not.toContain("Protected");

    await act(async () => {
      rejectSecond(new AppError({ code: "INTERNAL_ERROR", message: "Fail", status: 500 }));
      await Promise.resolve();
    });

    expect(container.querySelector("[data-status]")?.getAttribute("data-status")).toBe("error");
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it("does not clear storage or call onUnauthorized if unmounted before 401 settles", async () => {
    localStorage.setItem(ACTIVE_USER_STORAGE_KEY, "u1");
    localStorage.setItem("contexta_chats", "[]");

    let rejectMe!: (reason: unknown) => void;
    const fetchMe = vi.fn().mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectMe = reject;
        }),
    );
    const onUnauthorized = vi.fn();

    await act(async () => {
      root.render(React.createElement(GuardHarness, { fetchMe, onUnauthorized }));
    });

    await act(async () => {
      root.unmount();
      root = createRoot(container);
    });

    await act(async () => {
      rejectMe(new AppError({ code: "UNAUTHORIZED", message: "Expired", status: 401 }));
      await Promise.resolve();
    });

    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(localStorage.getItem("contexta_chats")).toBe("[]");
    expect(localStorage.getItem(ACTIVE_USER_STORAGE_KEY)).toBe("u1");
  });

  it("marks isSlow true after 5s while checking and resets on retry", async () => {
    vi.useFakeTimers();
    try {
      let resolveSecond!: (value: unknown) => void;
      const fetchMe = vi
        .fn()
        .mockImplementationOnce(() => new Promise(() => {}))
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveSecond = resolve;
            }),
        );
      const onUnauthorized = vi.fn();
      let triggerRetry!: () => void;

      await act(async () => {
        root.render(
          React.createElement(GuardHarness, {
            fetchMe,
            onUnauthorized,
            onRetryReady: (retry) => {
              triggerRetry = retry;
            },
          }),
        );
      });

      const node = () => container.querySelector("[data-status]");
      expect(node()?.getAttribute("data-status")).toBe("checking");
      expect(node()?.getAttribute("data-slow")).toBe("false");

      await act(async () => {
        vi.advanceTimersByTime(SLOW_SESSION_CHECK_MS - 1);
      });
      expect(node()?.getAttribute("data-slow")).toBe("false");

      await act(async () => {
        vi.advanceTimersByTime(1);
      });
      expect(node()?.getAttribute("data-status")).toBe("checking");
      expect(node()?.getAttribute("data-slow")).toBe("true");
      expect(container.textContent).toContain("Waking up the server, this can take a minute.");

      await act(async () => {
        triggerRetry();
      });
      expect(node()?.getAttribute("data-status")).toBe("checking");
      expect(node()?.getAttribute("data-slow")).toBe("false");

      await act(async () => {
        resolveSecond({ user: { id: "u1" } });
        await Promise.resolve();
      });
      expect(container.textContent).toContain("Protected");
    } finally {
      vi.useRealTimers();
    }
  });

  it("aborts /api/me and enters error state after the 90s timeout while preserving cache", async () => {
    vi.useFakeTimers();
    try {
      localStorage.setItem(ACTIVE_USER_STORAGE_KEY, "u1");
      localStorage.setItem("contexta_chats", JSON.stringify([{ id: "c1" }]));

      let receivedSignal: AbortSignal | undefined;
      const fetchMe = vi.fn((options?: { signal?: AbortSignal }) => {
        receivedSignal = options?.signal;
        return new Promise((_resolve, reject) => {
          options?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        });
      });
      const onUnauthorized = vi.fn();

      await act(async () => {
        root.render(React.createElement(GuardHarness, { fetchMe, onUnauthorized }));
      });

      expect(receivedSignal).toBeDefined();
      expect(receivedSignal?.aborted).toBe(false);
      expect(SESSION_CHECK_TIMEOUT_MS).toBe(90_000);

      await act(async () => {
        vi.advanceTimersByTime(SESSION_CHECK_TIMEOUT_MS);
        await Promise.resolve();
      });

      expect(receivedSignal?.aborted).toBe(true);
      expect(onUnauthorized).not.toHaveBeenCalled();
      expect(container.querySelector("[data-status]")?.getAttribute("data-status")).toBe("error");
      expect(localStorage.getItem("contexta_chats")).toBe(JSON.stringify([{ id: "c1" }]));
      expect(localStorage.getItem(ACTIVE_USER_STORAGE_KEY)).toBe("u1");
    } finally {
      vi.useRealTimers();
    }
  });

  it("aborts the request and clears timers on unmount", async () => {
    vi.useFakeTimers();
    try {
      let receivedSignal: AbortSignal | undefined;
      const fetchMe = vi.fn((options?: { signal?: AbortSignal }) => {
        receivedSignal = options?.signal;
        return new Promise(() => {});
      });
      const onUnauthorized = vi.fn();

      await act(async () => {
        root.render(React.createElement(GuardHarness, { fetchMe, onUnauthorized }));
      });

      expect(receivedSignal?.aborted).toBe(false);

      await act(async () => {
        root.unmount();
        root = createRoot(container);
      });

      expect(receivedSignal?.aborted).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("clears storage, cancels timers, and redirects when fetchMe throws 401 synchronously", async () => {
    vi.useFakeTimers();
    try {
      localStorage.setItem(ACTIVE_USER_STORAGE_KEY, "u1");
      localStorage.setItem("contexta_chats", JSON.stringify([{ id: "c1" }]));
      localStorage.setItem("contexta-theme", "dark");

      const events: string[] = [];
      const onUnauthorized = vi.fn(() => {
        events.push(`unauthorized:chats=${localStorage.getItem("contexta_chats")}`);
      });
      const fetchMe = vi.fn().mockImplementationOnce(() => {
        throw new AppError({ code: "UNAUTHORIZED", message: "Sign in", status: 401 });
      });

      await act(async () => {
        root.render(React.createElement(GuardHarness, { fetchMe, onUnauthorized }));
      });

      expect(onUnauthorized).toHaveBeenCalledTimes(1);
      expect(events).toEqual(["unauthorized:chats=null"]);
      expect(container.querySelector("[data-status]")?.getAttribute("data-status")).toBe("unauthenticated");
      expect(localStorage.getItem("contexta_chats")).toBeNull();
      expect(localStorage.getItem(ACTIVE_USER_STORAGE_KEY)).toBeNull();
      expect(localStorage.getItem("contexta-theme")).toBe("dark");
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not re-fetch when onUnauthorized changes reference and invokes the latest callback on 401", async () => {
    let rejectMe!: (reason: unknown) => void;
    const fetchMe = vi.fn(
      () =>
        new Promise((_resolve, reject) => {
          rejectMe = reject;
        }),
    );
    const firstUnauthorized = vi.fn();
    const latestUnauthorized = vi.fn();

    await act(async () => {
      root.render(
        React.createElement(GuardHarness, {
          fetchMe,
          onUnauthorized: firstUnauthorized,
        }),
      );
    });

    await act(async () => {
      root.render(
        React.createElement(GuardHarness, {
          fetchMe,
          onUnauthorized: latestUnauthorized,
        }),
      );
    });

    expect(fetchMe).toHaveBeenCalledTimes(1);

    await act(async () => {
      rejectMe(new AppError({ code: "UNAUTHORIZED", message: "Expired", status: 401 }));
      await Promise.resolve();
    });

    expect(firstUnauthorized).not.toHaveBeenCalled();
    expect(latestUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("resets status to checking when fetchMe changes after ready", async () => {
    vi.useFakeTimers();
    try {
      const fetchFirst = vi.fn().mockResolvedValueOnce({ user: { id: "u1" } });
      const fetchSecond = vi.fn(() => new Promise(() => {}));
      const onUnauthorized = vi.fn();

      await act(async () => {
        root.render(
          React.createElement(GuardHarness, {
            fetchMe: fetchFirst,
            onUnauthorized,
          }),
        );
        await Promise.resolve();
      });

      expect(container.textContent).toContain("Protected");

      await act(async () => {
        root.render(
          React.createElement(GuardHarness, {
            fetchMe: fetchSecond,
            onUnauthorized,
          }),
        );
      });

      expect(fetchSecond).toHaveBeenCalledTimes(1);
      expect(container.textContent).not.toContain("Protected");
      expect(container.querySelector("[data-status]")?.getAttribute("data-status")).toBe("checking");

      await act(async () => {
        vi.advanceTimersByTime(SLOW_SESSION_CHECK_MS);
      });

      expect(container.querySelector("[data-status]")?.getAttribute("data-status")).toBe("checking");
      expect(container.querySelector("[data-status]")?.getAttribute("data-slow")).toBe("true");
    } finally {
      vi.useRealTimers();
    }
  });

  it("works end-to-end with accountApi.me for non-JSON 200, malformed JSON, empty 401, and timeout abort", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      // 1) HTTP 200 text/html -> apiRequest returns null -> error, cache preserved
      localStorage.setItem(ACTIVE_USER_STORAGE_KEY, "u1");
      localStorage.setItem("contexta_chats", JSON.stringify([{ id: "c1" }]));
      const onUnauthorizedHtml = vi.fn();
      fetchSpy.mockResolvedValueOnce(
        new Response("<html>error</html>", {
          status: 200,
          headers: { "content-type": "text/html" },
        }),
      );

      await act(async () => {
        root.render(
          React.createElement(GuardHarness, {
            key: "html-200",
            fetchMe: accountApi.me,
            onUnauthorized: onUnauthorizedHtml,
          }),
        );
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(onUnauthorizedHtml).not.toHaveBeenCalled();
      expect(container.querySelector("[data-status]")?.getAttribute("data-status")).toBe("error");
      expect(localStorage.getItem("contexta_chats")).toBe(JSON.stringify([{ id: "c1" }]));

      // 2) HTTP 200 application/json with invalid JSON -> SyntaxError -> error, cache preserved
      const onUnauthorizedJson = vi.fn();
      fetchSpy.mockResolvedValueOnce(
        new Response("{broken", {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );

      await act(async () => {
        root.render(
          React.createElement(GuardHarness, {
            key: "bad-json",
            fetchMe: accountApi.me,
            onUnauthorized: onUnauthorizedJson,
          }),
        );
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(onUnauthorizedJson).not.toHaveBeenCalled();
      expect(container.querySelector("[data-status]")?.getAttribute("data-status")).toBe("error");
      expect(localStorage.getItem("contexta_chats")).toBe(JSON.stringify([{ id: "c1" }]));

      // 3) HTTP 401 without JSON body -> clears storage, calls onUnauthorized
      const onUnauthorized401 = vi.fn();
      fetchSpy.mockResolvedValueOnce(new Response("", { status: 401 }));

      await act(async () => {
        root.render(
          React.createElement(GuardHarness, {
            key: "empty-401",
            fetchMe: accountApi.me,
            onUnauthorized: onUnauthorized401,
          }),
        );
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(onUnauthorized401).toHaveBeenCalledTimes(1);
      expect(container.querySelector("[data-status]")?.getAttribute("data-status")).toBe("unauthenticated");
      expect(localStorage.getItem("contexta_chats")).toBeNull();
      expect(localStorage.getItem(ACTIVE_USER_STORAGE_KEY)).toBeNull();

      // 4) Timeout aborts the real fetch AbortSignal forwarded by accountApi.me
      vi.useFakeTimers();
      let forwardedSignal: AbortSignal | null | undefined;
      fetchSpy.mockImplementationOnce((_input, init) => {
        forwardedSignal = init?.signal;
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        });
      });
      const onUnauthorizedTimeout = vi.fn();
      localStorage.setItem(ACTIVE_USER_STORAGE_KEY, "u1");
      localStorage.setItem("contexta_chats", JSON.stringify([{ id: "c1" }]));

      await act(async () => {
        root.render(
          React.createElement(GuardHarness, {
            key: "timeout-real",
            fetchMe: accountApi.me,
            onUnauthorized: onUnauthorizedTimeout,
          }),
        );
      });

      expect(forwardedSignal).toBeDefined();
      expect(forwardedSignal?.aborted).toBe(false);

      await act(async () => {
        vi.advanceTimersByTime(SESSION_CHECK_TIMEOUT_MS);
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(forwardedSignal?.aborted).toBe(true);
      expect(onUnauthorizedTimeout).not.toHaveBeenCalled();
      expect(container.querySelector("[data-status]")?.getAttribute("data-status")).toBe("error");
      expect(localStorage.getItem("contexta_chats")).toBe(JSON.stringify([{ id: "c1" }]));
    } finally {
      vi.useRealTimers();
      fetchSpy.mockRestore();
    }
  });
});
