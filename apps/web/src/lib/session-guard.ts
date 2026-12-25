"use client";

import * as React from "react";
import { accountApi } from "@/lib/api";
import { clearContextaStorage, syncActiveUserStorage } from "@/lib/storage";
import { AppError } from "@/lib/types";

export type SessionGuardStatus = "checking" | "ready" | "unauthenticated" | "error";

export const SLOW_SESSION_CHECK_MS = 5_000;
export const SESSION_CHECK_TIMEOUT_MS = 90_000;

export interface SessionGuardResult {
  status: SessionGuardStatus;
  isSlow: boolean;
  retry: () => void;
}

function extractUserId(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const user = (payload as { user?: unknown }).user;
  if (!user || typeof user !== "object" || Array.isArray(user)) return null;
  const id = (user as { id?: unknown }).id;
  return typeof id === "string" && id.trim().length > 0 ? id : null;
}

/**
 * Checks `/api/me` on mount inside `(app)` routes (fail-closed):
 * - HTTP 401 clears user storage and triggers `onUnauthorized`.
 * - Any other failure, timeout, or payload without a valid `user.id` enters
 *   `"error"` without touching cached storage.
 * - Marks `isSlow` after `SLOW_SESSION_CHECK_MS` while still checking.
 * - Only a valid `user.id` transitions to `"ready"`.
 */
export function useSessionGuard(
  onUnauthorized: () => void,
  fetchMe: (options?: { signal?: AbortSignal }) => Promise<unknown> = accountApi.me,
): SessionGuardResult {
  const [status, setStatus] = React.useState<SessionGuardStatus>("checking");
  const [isSlow, setIsSlow] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);
  const onUnauthorizedRef = React.useRef(onUnauthorized);

  React.useEffect(() => {
    onUnauthorizedRef.current = onUnauthorized;
  }, [onUnauthorized]);

  const retry = React.useCallback(() => {
    setStatus("checking");
    setIsSlow(false);
    setAttempt((prev) => prev + 1);
  }, []);

  React.useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setStatus("checking");
    setIsSlow(false);

    const slowTimer = setTimeout(() => {
      if (active) setIsSlow(true);
    }, SLOW_SESSION_CHECK_MS);

    const clearTimers = () => {
      clearTimeout(slowTimer);
      clearTimeout(timeoutTimer);
    };

    const timeoutTimer = setTimeout(() => {
      if (!active) return;
      active = false;
      clearTimers();
      controller.abort();
      setIsSlow(false);
      setStatus("error");
    }, SESSION_CHECK_TIMEOUT_MS);

    const handleFailure = (error: unknown) => {
      if (!active) return;
      clearTimers();
      setIsSlow(false);
      if (error instanceof AppError && error.status === 401) {
        clearContextaStorage();
        setStatus("unauthenticated");
        onUnauthorizedRef.current();
        return;
      }
      setStatus("error");
    };

    let request: Promise<unknown>;
    try {
      request = Promise.resolve(fetchMe({ signal: controller.signal }));
    } catch (error: unknown) {
      handleFailure(error);
      return () => {
        active = false;
        clearTimers();
        controller.abort();
      };
    }

    request
      .then((payload) => {
        if (!active) return;
        clearTimers();
        setIsSlow(false);
        const currentUserId = extractUserId(payload);
        if (!currentUserId) {
          setStatus("error");
          return;
        }
        syncActiveUserStorage(currentUserId);
        setStatus("ready");
      })
      .catch(handleFailure);

    return () => {
      active = false;
      clearTimers();
      controller.abort();
    };
  }, [fetchMe, attempt]);

  return { status, isSlow, retry };
}
