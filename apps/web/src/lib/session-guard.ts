"use client";

import * as React from "react";
import { accountApi } from "@/lib/api";
import { AppError } from "@/lib/types";

export type SessionGuardStatus = "checking" | "ready" | "unauthenticated";

/**
 * Checks `/api/me` on mount inside `(app)` routes and triggers `onUnauthorized`
 * when the backend rejects the session with HTTP 401.
 */
export function useSessionGuard(
  onUnauthorized: () => void,
  fetchMe: () => Promise<unknown> = accountApi.me,
): SessionGuardStatus {
  const [status, setStatus] = React.useState<SessionGuardStatus>("checking");

  React.useEffect(() => {
    let active = true;
    fetchMe()
      .then(() => {
        if (active) setStatus("ready");
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof AppError && error.status === 401) {
          setStatus("unauthenticated");
          onUnauthorized();
          return;
        }
        // Keep the UI usable when the server is unreachable (status !== 401).
        setStatus("ready");
      });
    return () => {
      active = false;
    };
  }, [fetchMe, onUnauthorized]);

  return status;
}
