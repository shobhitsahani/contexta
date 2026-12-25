"use client";

import * as React from "react";
import { accountApi } from "@/lib/api";
import { syncActiveUserStorage } from "@/lib/storage";
import { AppError } from "@/lib/types";

export type SessionGuardStatus = "checking" | "ready" | "unauthenticated";

function extractUserId(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const user = (payload as { user?: unknown }).user;
  if (!user || typeof user !== "object") return null;
  const id = (user as { id?: unknown }).id;
  return typeof id === "string" && id.trim().length > 0 ? id : null;
}

/**
 * Checks `/api/me` on mount inside `(app)` routes, clears stale browser cache
 * when the signed-in user changes, and triggers `onUnauthorized` when the
 * backend rejects the session with HTTP 401.
 */
export function useSessionGuard(
  onUnauthorized: () => void,
  fetchMe: () => Promise<unknown> = accountApi.me,
): SessionGuardStatus {
  const [status, setStatus] = React.useState<SessionGuardStatus>("checking");

  React.useEffect(() => {
    let active = true;
    fetchMe()
      .then((payload) => {
        if (!active) return;
        const currentUserId = extractUserId(payload);
        if (currentUserId) {
          syncActiveUserStorage(currentUserId);
        }
        setStatus("ready");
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
