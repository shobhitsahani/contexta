"use client";

import * as React from "react";
import {
  type Theme,
  DEFAULT_THEME,
  applyTheme,
  nextTheme,
  persistTheme,
  readStoredTheme,
} from "./theme-core";

export type { Theme };
export { getStoredTheme, getSystemTheme, resolveTheme, applyTheme } from "./theme-core";

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === "contexta-theme") listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getSnapshot(): Theme {
  if (typeof document === "undefined") return DEFAULT_THEME;
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

function getServerSnapshot(): Theme {
  return DEFAULT_THEME;
}

interface ThemeContextValue {
  theme: Theme;
  resolved: Theme;
  setTheme: (theme: Theme) => void;
  toggle: (theme?: Theme) => void;
}

const ThemeContext = React.createContext<ThemeContextValue | null>(null);

/**
 * Theme state lives on <html data-theme>. The blocking script in the root
 * layout writes it before paint, so there is never a flash of the wrong
 * theme; useSyncExternalStore keeps React in sync with that DOM value.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const setTheme = React.useCallback((value: Theme) => {
    applyTheme(value);
    persistTheme(value);
    listeners.forEach((listener) => listener());
  }, []);

  const toggle = React.useCallback(
    (value?: Theme) => setTheme(value ?? nextTheme(getSnapshot())),
    [setTheme],
  );

  React.useEffect(() => {
    // Guarantees a theme when this provider is used without the inline script
    // (for example in a component test). The inline script normally wins.
    applyTheme(readStoredTheme());
    // Signals that React has hydrated and event handlers are attached. E2E
    // tests wait on this so they never type into a not-yet-hydrated form.
    document.documentElement.setAttribute("data-hydrated", "true");
  }, []);

  const value = React.useMemo(
    () => ({ theme, resolved: theme, setTheme, toggle }),
    [theme, setTheme, toggle],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = React.useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}
