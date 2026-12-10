"use client";

import { Toaster } from "sonner";
import { useTheme } from "@/lib/theme";

/** Bottom-center toasts with the token palette and a short 120ms enter. */
export function AppToaster() {
  const { theme } = useTheme();

  return (
    <Toaster
      position="bottom-center"
      theme={theme}
      duration={5000}
      closeButton
      offset={24}
      toastOptions={{
        className: "contexta-toast",
        style: {
          background: "var(--surface)",
          color: "var(--text)",
          border: "1px solid var(--border)",
          borderRadius: "12px",
          boxShadow: "var(--shadow-menu)",
          fontSize: "14px",
          lineHeight: "1.5",
          padding: "12px 14px",
          animation: "toast-in 120ms cubic-bezier(0.23, 1, 0.32, 1)",
        },
      }}
    />
  );
}
