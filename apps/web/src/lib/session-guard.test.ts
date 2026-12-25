import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACTIVE_USER_STORAGE_KEY } from "./storage";
import { AppError } from "./types";
import { useSessionGuard } from "./session-guard";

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
}: {
  fetchMe: () => Promise<unknown>;
  onUnauthorized: () => void;
  onProtectedMount?: (snapshot: { chats: string | null; activeUserId: string | null }) => void;
}) {
  const status = useSessionGuard(onUnauthorized, fetchMe);
  if (status !== "ready") {
    return React.createElement("div", { "data-status": status });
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

  it("redirects to /login when /api/me returns 401", async () => {
    const onUnauthorized = vi.fn();
    const fetchMe = vi.fn().mockRejectedValueOnce(
      new AppError({ code: "UNAUTHORIZED", message: "Sign in", status: 401 }),
    );

    await act(async () => {
      root.render(React.createElement(GuardHarness, { fetchMe, onUnauthorized }));
      await Promise.resolve();
    });

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(container.textContent).not.toContain("Protected");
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

  it("leaves storage untouched when /api/me omits user.id", async () => {
    localStorage.setItem(ACTIVE_USER_STORAGE_KEY, "u1");
    localStorage.setItem("contexta_chats", "[]");

    const onUnauthorized = vi.fn();
    const fetchMe = vi.fn().mockResolvedValueOnce({});

    await act(async () => {
      root.render(React.createElement(GuardHarness, { fetchMe, onUnauthorized }));
      await Promise.resolve();
    });

    expect(container.textContent).toContain("Protected");
    expect(localStorage.getItem("contexta_chats")).toBe("[]");
    expect(localStorage.getItem(ACTIVE_USER_STORAGE_KEY)).toBe("u1");
  });

  it("does not redirect on non-401 network failures", async () => {
    const onUnauthorized = vi.fn();
    const fetchMe = vi.fn().mockRejectedValueOnce(
      new AppError({ code: "INTERNAL_ERROR", message: "Offline", status: 0 }),
    );

    await act(async () => {
      root.render(React.createElement(GuardHarness, { fetchMe, onUnauthorized }));
      await Promise.resolve();
    });

    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Protected");
  });
});
