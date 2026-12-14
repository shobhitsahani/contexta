import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/types";

const { replaceMock, pushMock, meMock } = vi.hoisted(() => ({
  replaceMock: vi.fn(),
  pushMock: vi.fn(),
  meMock: vi.fn(),
}));

const routerMock = { replace: replaceMock, push: pushMock };

vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
}));

vi.mock("@/lib/api", () => ({
  accountApi: { me: meMock },
}));

vi.mock("@/context/app-context", () => ({
  AppProvider: ({ children }: { children: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children),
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
});
