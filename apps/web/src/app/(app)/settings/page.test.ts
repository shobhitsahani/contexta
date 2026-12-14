import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { pushMock, meMock, logoutMock, deleteAccountMock, usageGetMock } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  meMock: vi.fn(),
  logoutMock: vi.fn(),
  deleteAccountMock: vi.fn(),
  usageGetMock: vi.fn(),
}));

const routerMock = { push: pushMock, replace: vi.fn() };

vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) =>
    React.createElement("a", { href, ...props }, children),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@/lib/theme", () => ({
  useTheme: () => ({ theme: "dark", setTheme: vi.fn() }),
}));

vi.mock("@/lib/api", () => ({
  accountApi: {
    me: meMock,
    exportData: vi.fn(),
    deleteAccount: deleteAccountMock,
  },
  authApi: { logout: logoutMock },
  usageApi: { get: usageGetMock },
}));

vi.mock("@/components/api-key-form", () => ({
  ApiKeyForm: () => null,
}));

vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? React.createElement("div", { "data-dialog": "open" }, children) : null,
  DialogContent: ({ children }: { children: React.ReactNode }) =>
    React.createElement("div", null, children),
  DialogHeader: ({ children }: { children: React.ReactNode }) =>
    React.createElement("div", null, children),
  DialogTitle: ({ children }: { children: React.ReactNode }) =>
    React.createElement("h4", null, children),
  DialogDescription: ({ children }: { children: React.ReactNode }) =>
    React.createElement("p", null, children),
}));

import SettingsPage from "./page";

describe("SettingsPage storage cleanup on logout and account deletion", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    pushMock.mockReset();
    meMock.mockReset().mockResolvedValue({
      user: {
        email: "user@example.com",
        name: "User",
        emailVerified: true,
        privacyConsentAt: "2026-01-01T00:00:00Z",
      },
    });
    logoutMock.mockReset().mockResolvedValue(undefined);
    deleteAccountMock.mockReset().mockResolvedValue(undefined);
    usageGetMock.mockReset().mockResolvedValue({ hasOwnKey: false });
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

  it("clears contexta-preferences and user keys on sign out while preserving theme", async () => {
    localStorage.setItem("contexta-preferences", JSON.stringify({ memories: [{ id: "m1" }] }));
    localStorage.setItem("contexta_chats", "[]");
    localStorage.setItem("contexta-theme", "dark");

    await act(async () => {
      root.render(React.createElement(SettingsPage));
      await Promise.resolve();
      await Promise.resolve();
    });

    const signOutBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("Sign out"),
    );
    expect(signOutBtn).toBeTruthy();

    await act(async () => {
      signOutBtn!.click();
      await Promise.resolve();
    });

    expect(localStorage.getItem("contexta-preferences")).toBeNull();
    expect(localStorage.getItem("contexta_chats")).toBeNull();
    expect(localStorage.getItem("contexta-theme")).toBe("dark");
    expect(pushMock).toHaveBeenCalledWith("/login");
  });

  it("clears contexta-preferences and user keys on account deletion while preserving theme", async () => {
    localStorage.setItem("contexta-preferences", JSON.stringify({ projects: [{ id: "p1" }] }));
    localStorage.setItem("contexta_chats", "[]");
    localStorage.setItem("contexta-theme", "light");

    await act(async () => {
      root.render(React.createElement(SettingsPage));
      await Promise.resolve();
      await Promise.resolve();
    });

    const dataTab = container.querySelector<HTMLButtonElement>("#settings-tab-data");
    await act(async () => {
      dataTab!.click();
    });

    const openDeleteBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("Delete account"),
    );
    await act(async () => {
      openDeleteBtn!.click();
    });

    const input = container.querySelector<HTMLInputElement>("#delete-confirm");
    expect(input).toBeTruthy();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(input!, "user@example.com");
      input!.dispatchEvent(new Event("input", { bubbles: true }));
    });

    const confirmBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>("[data-dialog='open'] button"),
    ).find(
      (btn) => btn.textContent?.includes("Delete account"),
    );
    await act(async () => {
      confirmBtn!.click();
      await Promise.resolve();
    });

    expect(deleteAccountMock).toHaveBeenCalledWith({ confirm: "user@example.com" });
    expect(localStorage.getItem("contexta-preferences")).toBeNull();
    expect(localStorage.getItem("contexta_chats")).toBeNull();
    expect(localStorage.getItem("contexta-theme")).toBe("light");
    expect(pushMock).toHaveBeenCalledWith("/");
  });
});
