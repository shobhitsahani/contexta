import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "./types";
import { useSessionGuard } from "./session-guard";

function GuardHarness({
  fetchMe,
  onUnauthorized,
}: {
  fetchMe: () => Promise<unknown>;
  onUnauthorized: () => void;
}) {
  const status = useSessionGuard(onUnauthorized, fetchMe);
  if (status !== "ready") {
    return React.createElement("div", { "data-status": status });
  }
  return React.createElement("div", { "data-status": status }, "Protected");
}

describe("useSessionGuard", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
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

  it("renders protected content when /api/me succeeds", async () => {
    const onUnauthorized = vi.fn();
    const fetchMe = vi.fn().mockResolvedValueOnce({ user: { id: "u1" } });

    await act(async () => {
      root.render(React.createElement(GuardHarness, { fetchMe, onUnauthorized }));
      await Promise.resolve();
    });

    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Protected");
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
