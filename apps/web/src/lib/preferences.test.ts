import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearContextaStorage } from "./storage";
import { updatePreferences, usePreferences } from "./preferences";

function PreferencesProbe() {
  const { preferences } = usePreferences();
  return React.createElement(
    "div",
    { "data-testid": "memories" },
    JSON.stringify(preferences.memories),
  );
}

describe("preferences storage clear", () => {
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
    vi.restoreAllMocks();
    await act(async () => {
      root.unmount();
    });
    container.remove();
    localStorage.clear();
    clearContextaStorage();
  });

  it("resets in-memory preferences and DOM styles on clear even when setItem failed", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });

    await act(async () => {
      updatePreferences({
        memories: [{ id: "m1", text: "private user A memory", createdAt: "2026-01-01" }],
        chatDirection: "rtl",
      });
      root.render(React.createElement(PreferencesProbe));
    });

    expect(container.textContent).toContain("private user A memory");
    expect(document.documentElement.getAttribute("dir")).toBe("rtl");

    await act(async () => {
      clearContextaStorage();
    });

    expect(container.textContent).toBe("[]");
    expect(document.documentElement.getAttribute("dir")).toBeNull();
  });
});
