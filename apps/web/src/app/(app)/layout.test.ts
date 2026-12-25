import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onContextaStorageCleared } from "@/lib/storage";
import { AppError } from "@/lib/types";

const { replaceMock, pushMock, meMock, appProviderMountMock } = vi.hoisted(() => ({
  replaceMock: vi.fn(),
  pushMock: vi.fn(),
  meMock: vi.fn(),
  appProviderMountMock: vi.fn(),
}));

const routerMock = { replace: replaceMock, push: pushMock };

vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
}));

vi.mock("@/lib/api", () => ({
  accountApi: { me: meMock },
}));

vi.mock("@/context/app-context", () => ({
  AppProvider: ({ children }: { children: React.ReactNode }) => {
    appProviderMountMock({
      chats: localStorage.getItem("contexta_chats"),
      activeUserId: localStorage.getItem("contexta_active_user_id"),
    });
    return React.createElement(React.Fragment, null, children);
  },
}));

vi.mock("@/components/sidebar", () => ({
  Sidebar: () => null,
}));

vi.mock("@/components/ui-context", () => ({
  UiProvider: ({ children }: { children: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children),
}));

vi.mock("@/components/banners", () => ({
  OfflineBanner: () => null,
}));

vi.mock("@/components/dialogs/keyboard-shortcuts-dialog", () => ({
  KeyboardShortcutsDialog: () => null,
}));

vi.mock("@/components/dialogs/api-key-dialog", () => ({
  ApiKeyDialog: () => null,
}));

vi.mock("@/components/dialogs/out-of-questions-dialog", () => ({
  OutOfQuestionsDialog: () => null,
}));

vi.mock("@/components/dialogs/settings-dialog", () => ({
  SettingsDialog: () => null,
}));

vi.mock("@/components/dialogs/create-project-dialog", () => ({
  CreateProjectDialog: () => null,
}));

import AppLayout from "./layout";

describe("AppLayout 401 redirect", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    replaceMock.mockReset();
    meMock.mockReset();
    appProviderMountMock.mockReset();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    vi.useRealTimers();
    await act(async () => {
      root.unmount();
    });
    container.remove();
    localStorage.clear();
  });

  it("shows accessible static loading skeleton while /api/me is pending without mounting AppProvider or leaking cached chat titles", async () => {
    localStorage.setItem("contexta_active_user_id", "user-prev");
    localStorage.setItem(
      "contexta_chats",
      JSON.stringify([{ id: "c-prev", title: "Confidential Q4 Report" }]),
    );

    meMock.mockImplementationOnce(() => new Promise(() => {}));

    await act(async () => {
      root.render(
        React.createElement(AppLayout, null, React.createElement("div", null, "Secret Workspace")),
      );
    });

    const statusEl = container.querySelector('[role="status"]');
    expect(statusEl).not.toBeNull();
    expect(statusEl?.getAttribute("aria-busy")).toBe("true");
    expect(statusEl?.querySelector(".sr-only")?.textContent).toBe("Loading");
    expect(statusEl?.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThan(0);
    expect(container.querySelector(".motion-safe\\:animate-pulse")).not.toBeNull();
    expect(
      statusEl?.querySelector("button, a, input, select, textarea, [tabindex]"),
    ).toBeNull();
    expect(appProviderMountMock).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain("Secret Workspace");
    expect(container.textContent).not.toContain("Confidential Q4 Report");
    expect(container.textContent).not.toContain("Waking up the server");
  });

  it("shows the slow-server message after 5s while /api/me is still pending", async () => {
    vi.useFakeTimers();
    meMock.mockImplementationOnce(() => new Promise(() => {}));

    await act(async () => {
      root.render(
        React.createElement(AppLayout, null, React.createElement("div", null, "Secret Workspace")),
      );
    });

    expect(container.textContent).not.toContain("Waking up the server");

    await act(async () => {
      vi.advanceTimersByTime(5_000);
    });

    const statusEl = container.querySelector('[role="status"]');
    expect(statusEl).not.toBeNull();
    expect(statusEl?.getAttribute("aria-busy")).toBe("true");
    expect(container.textContent).toContain("Waking up the server, this can take a minute.");
    expect(appProviderMountMock).not.toHaveBeenCalled();
  });

  it("clears stored user data before redirecting to /login on 401", async () => {
    localStorage.setItem("contexta_chats", JSON.stringify([{ id: "c1" }]));
    localStorage.setItem("contexta-preferences", JSON.stringify({ memories: [{ id: "m1" }] }));
    localStorage.setItem("contexta-theme", "light");

    meMock.mockRejectedValueOnce(
      new AppError({ code: "UNAUTHORIZED", message: "Sign in", status: 401 }),
    );

    const events: string[] = [];
    replaceMock.mockImplementation((path: string) => {
      events.push(`replace:${path}:chats=${localStorage.getItem("contexta_chats")}`);
    });

    await act(async () => {
      root.render(
        React.createElement(AppLayout, null, React.createElement("div", null, "Secret")),
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(localStorage.getItem("contexta_chats")).toBeNull();
    expect(localStorage.getItem("contexta-preferences")).toBeNull();
    expect(localStorage.getItem("contexta-theme")).toBe("light");
    expect(events).toEqual(["replace:/login:chats=null"]);
  });

  it("clears stale user storage and updates active user id before mounting AppProvider on account switch", async () => {
    localStorage.setItem("contexta_active_user_id", "user-old");
    localStorage.setItem("contexta_chats", JSON.stringify([{ id: "ghui" }]));
    localStorage.setItem("contexta_documents", JSON.stringify([{ id: "doc-old" }]));
    localStorage.setItem("contexta-preferences", JSON.stringify({ memories: [{ id: "m1" }] }));
    localStorage.setItem("contexta-theme", "dark");

    meMock.mockResolvedValueOnce({
      user: {
        id: "user-new",
        email: "new@example.com",
        name: null,
        emailVerified: true,
        privacyConsentAt: null,
        privacyVersion: null,
      },
      privacy: { version: "1", text: "" },
    });

    await act(async () => {
      root.render(
        React.createElement(AppLayout, null, React.createElement("div", null, "Workspace")),
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(replaceMock).not.toHaveBeenCalled();
    expect(appProviderMountMock).toHaveBeenCalledWith({
      chats: null,
      activeUserId: "user-new",
    });
    expect(localStorage.getItem("contexta_chats")).toBeNull();
    expect(localStorage.getItem("contexta_documents")).toBeNull();
    expect(localStorage.getItem("contexta-preferences")).toBeNull();
    expect(localStorage.getItem("contexta-theme")).toBe("dark");
    expect(localStorage.getItem("contexta_active_user_id")).toBe("user-new");
    expect(container.textContent).toContain("Workspace");
  });

  it("does not mount AppProvider or clear cache on 5xx, and shows retry screen", async () => {
    localStorage.setItem("contexta_active_user_id", "u1");
    localStorage.setItem("contexta_chats", JSON.stringify([{ id: "c1" }]));
    localStorage.setItem("contexta-preferences", JSON.stringify({ kept: true }));

    meMock.mockRejectedValueOnce(
      new AppError({ code: "INTERNAL_ERROR", message: "Server error", status: 500 }),
    );

    await act(async () => {
      root.render(
        React.createElement(AppLayout, null, React.createElement("div", null, "Secret")),
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(replaceMock).not.toHaveBeenCalled();
    expect(appProviderMountMock).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    expect(container.textContent).toContain("Can't connect.");
    expect(container.querySelector("button")?.textContent).toMatch(/^retry$/i);
    expect(container.textContent).not.toContain("Secret");
    expect(localStorage.getItem("contexta_active_user_id")).toBe("u1");
    expect(localStorage.getItem("contexta_chats")).toBe(JSON.stringify([{ id: "c1" }]));
    expect(localStorage.getItem("contexta-preferences")).toBe(JSON.stringify({ kept: true }));
  });

  it("does not mount AppProvider, leak cached chat titles, or clear cache on network error, bad JSON, missing user.id, or timeout", async () => {
    const cases: Array<{ label: string; setup: () => void; advanceMs?: number }> = [
      {
        label: "network error",
        setup: () =>
          meMock.mockRejectedValueOnce(
            new AppError({ code: "INTERNAL_ERROR", message: "Offline", status: 0 }),
          ),
      },
      {
        label: "bad JSON",
        setup: () => meMock.mockRejectedValueOnce(new SyntaxError("Unexpected token")),
      },
      {
        label: "missing user.id",
        setup: () => meMock.mockResolvedValueOnce({ user: {} }),
      },
      {
        label: "timeout",
        advanceMs: 90_000,
        setup: () =>
          meMock.mockImplementationOnce(
            (options?: { signal?: AbortSignal }) =>
              new Promise((_resolve, reject) => {
                options?.signal?.addEventListener("abort", () => {
                  reject(new DOMException("Aborted", "AbortError"));
                });
              }),
          ),
      },
    ];

    for (const testCase of cases) {
      if (testCase.advanceMs) {
        vi.useFakeTimers();
      } else {
        vi.useRealTimers();
      }
      localStorage.clear();
      localStorage.setItem("contexta_active_user_id", "u1");
      localStorage.setItem(
        "contexta_chats",
        JSON.stringify([{ id: testCase.label, title: "Private Cached Title" }]),
      );
      replaceMock.mockReset();
      meMock.mockReset();
      appProviderMountMock.mockReset();
      testCase.setup();

      await act(async () => {
        root.render(
          React.createElement(AppLayout, {
            key: testCase.label,
            children: React.createElement("div", null, "Secret"),
          }),
        );
        await Promise.resolve();
        await Promise.resolve();
      });

      if (testCase.advanceMs !== undefined) {
        const advanceMs = testCase.advanceMs;
        await act(async () => {
          vi.advanceTimersByTime(advanceMs);
          await Promise.resolve();
          await Promise.resolve();
        });
      }

      expect(replaceMock, testCase.label).not.toHaveBeenCalled();
      expect(appProviderMountMock, testCase.label).not.toHaveBeenCalled();
      expect(container.querySelector('[role="alert"]'), testCase.label).not.toBeNull();
      expect(container.textContent, testCase.label).toContain("Can't connect.");
      expect(container.querySelector("button")?.textContent, testCase.label).toMatch(/^retry$/i);
      expect(container.textContent, testCase.label).not.toContain("Secret");
      expect(container.textContent, testCase.label).not.toContain("Private Cached Title");
      expect(localStorage.getItem("contexta_active_user_id"), testCase.label).toBe("u1");
      expect(localStorage.getItem("contexta_chats"), testCase.label).toBe(
        JSON.stringify([{ id: testCase.label, title: "Private Cached Title" }]),
      );
    }
  });

  it("sends only one new request when Retry is clicked repeatedly", async () => {
    meMock
      .mockRejectedValueOnce(
        new AppError({ code: "INTERNAL_ERROR", message: "Server error", status: 500 }),
      )
      .mockImplementationOnce(() => new Promise(() => {}));

    await act(async () => {
      root.render(
        React.createElement(AppLayout, null, React.createElement("div", null, "Workspace")),
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    const retryButton = container.querySelector("button");
    expect(retryButton).not.toBeNull();

    await act(async () => {
      retryButton?.click();
      retryButton?.click();
      await Promise.resolve();
    });

    expect(meMock).toHaveBeenCalledTimes(2);
    expect(container.querySelector('[role="status"]')).not.toBeNull();
    expect(appProviderMountMock).not.toHaveBeenCalled();
  });

  it("retries /api/me from the retry screen and mounts AppProvider on valid user.id", async () => {
    localStorage.setItem("contexta_active_user_id", "u1");
    localStorage.setItem("contexta_chats", JSON.stringify([{ id: "c1" }]));

    meMock
      .mockRejectedValueOnce(
        new AppError({ code: "INTERNAL_ERROR", message: "Server error", status: 503 }),
      )
      .mockResolvedValueOnce({
        user: {
          id: "u1",
          email: "u1@example.com",
          name: null,
          emailVerified: true,
          privacyConsentAt: null,
          privacyVersion: null,
        },
        privacy: { version: "1", text: "" },
      });

    await act(async () => {
      root.render(
        React.createElement(AppLayout, null, React.createElement("div", null, "Workspace")),
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(appProviderMountMock).not.toHaveBeenCalled();
    const retryButton = container.querySelector("button");
    expect(retryButton).not.toBeNull();

    await act(async () => {
      retryButton?.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(meMock).toHaveBeenCalledTimes(2);
    expect(replaceMock).not.toHaveBeenCalled();
    expect(appProviderMountMock).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain("Workspace");
    expect(localStorage.getItem("contexta_chats")).toBe(JSON.stringify([{ id: "c1" }]));
  });

  it("clears storage and redirects to /login when retry returns 401", async () => {
    localStorage.setItem("contexta_active_user_id", "u1");
    localStorage.setItem("contexta_chats", JSON.stringify([{ id: "c1" }]));
    localStorage.setItem("contexta-theme", "light");

    meMock
      .mockRejectedValueOnce(
        new AppError({ code: "INTERNAL_ERROR", message: "Server error", status: 500 }),
      )
      .mockRejectedValueOnce(
        new AppError({ code: "UNAUTHORIZED", message: "Sign in", status: 401 }),
      );

    await act(async () => {
      root.render(
        React.createElement(AppLayout, null, React.createElement("div", null, "Secret")),
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(localStorage.getItem("contexta_chats")).toBe(JSON.stringify([{ id: "c1" }]));
    const retryButton = container.querySelector("button");
    expect(retryButton).not.toBeNull();

    await act(async () => {
      retryButton?.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(meMock).toHaveBeenCalledTimes(2);
    expect(appProviderMountMock).not.toHaveBeenCalled();
    expect(localStorage.getItem("contexta_chats")).toBeNull();
    expect(localStorage.getItem("contexta_active_user_id")).toBeNull();
    expect(localStorage.getItem("contexta-theme")).toBe("light");
    expect(replaceMock).toHaveBeenCalledWith("/login");
  });

  it("fires onContextaStorageCleared exactly once on 401 and never on non-401 errors", async () => {
    const clearListener = vi.fn();
    const unsubscribe = onContextaStorageCleared(clearListener);
    try {
      localStorage.setItem("contexta_active_user_id", "u1");
      localStorage.setItem("contexta_chats", JSON.stringify([{ id: "c1" }]));

      meMock.mockRejectedValueOnce(
        new AppError({ code: "INTERNAL_ERROR", message: "Server error", status: 500 }),
      );

      await act(async () => {
        root.render(
          React.createElement(AppLayout, {
            key: "err-500",
            children: React.createElement("div", null, "Secret"),
          }),
        );
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(clearListener).toHaveBeenCalledTimes(0);

      meMock.mockRejectedValueOnce(
        new AppError({ code: "UNAUTHORIZED", message: "Sign in", status: 401 }),
      );

      await act(async () => {
        root.render(
          React.createElement(AppLayout, {
            key: "err-401",
            children: React.createElement("div", null, "Secret"),
          }),
        );
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(clearListener).toHaveBeenCalledTimes(1);
    } finally {
      unsubscribe();
    }
  });

  it("keeps Retry usable across consecutive failures and clears stale cache if retry resolves to a different user", async () => {
    localStorage.setItem("contexta_active_user_id", "user-old");
    localStorage.setItem("contexta_chats", JSON.stringify([{ id: "c-old" }]));

    meMock
      .mockRejectedValueOnce(
        new AppError({ code: "INTERNAL_ERROR", message: "Down 1", status: 500 }),
      )
      .mockRejectedValueOnce(
        new AppError({ code: "INTERNAL_ERROR", message: "Down 2", status: 502 }),
      )
      .mockResolvedValueOnce({
        user: {
          id: "user-new",
          email: "new@example.com",
          name: null,
          emailVerified: true,
          privacyConsentAt: null,
          privacyVersion: null,
        },
        privacy: { version: "1", text: "" },
      });

    await act(async () => {
      root.render(
        React.createElement(AppLayout, null, React.createElement("div", null, "Workspace")),
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(localStorage.getItem("contexta_chats")).toBe(JSON.stringify([{ id: "c-old" }]));

    await act(async () => {
      container.querySelector("button")?.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    const secondRetryButton = container.querySelector("button");
    expect(secondRetryButton).not.toBeNull();
    expect(secondRetryButton?.disabled).toBe(false);
    expect(localStorage.getItem("contexta_chats")).toBe(JSON.stringify([{ id: "c-old" }]));
    expect(appProviderMountMock).not.toHaveBeenCalled();

    await act(async () => {
      secondRetryButton?.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(meMock).toHaveBeenCalledTimes(3);
    expect(appProviderMountMock).toHaveBeenCalledWith({
      chats: null,
      activeUserId: "user-new",
    });
    expect(localStorage.getItem("contexta_chats")).toBeNull();
    expect(localStorage.getItem("contexta_active_user_id")).toBe("user-new");
    expect(container.textContent).toContain("Workspace");
  });
});
