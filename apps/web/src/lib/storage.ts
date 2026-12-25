const CONTEXTA_STORAGE_PREFIX = "contexta_";
const EXTRA_USER_STORAGE_KEYS = new Set(["contexta-preferences"]);
export const ACTIVE_USER_STORAGE_KEY = "contexta_active_user_id";
const clearListeners = new Set<() => void>();

/** Subscribes to full user-storage clears (sign-out, account deletion, 401 redirect). */
export function onContextaStorageCleared(listener: () => void): () => void {
  clearListeners.add(listener);
  return () => {
    clearListeners.delete(listener);
  };
}

function getDefaultStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Removes every `contexta_*` key and user preference data (`contexta-preferences`)
 * from localStorage on sign-out, account deletion, or 401 redirect while leaving
 * UI-only preferences such as theme intact.
 */
export function clearContextaStorage(storage?: Storage | null): void {
  const defaultStorage = getDefaultStorage();
  const target = storage ?? defaultStorage;
  if (
    storage === undefined ||
    storage === null ||
    (defaultStorage !== null && storage === defaultStorage)
  ) {
    for (const listener of clearListeners) {
      try {
        listener();
      } catch {
        // Ignore subscriber errors during storage cleanup.
      }
    }
  }
  if (!target) return;

  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < target.length; i += 1) {
      const key = target.key(i);
      if (
        key &&
        (key.startsWith(CONTEXTA_STORAGE_PREFIX) ||
          EXTRA_USER_STORAGE_KEYS.has(key))
      ) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      target.removeItem(key);
    }
  } catch {
    // Ignore storage errors (e.g. restricted browsing modes).
  }
}

/**
 * Ensures cached user-scoped localStorage belongs to `userId`.
 * When `contexta_active_user_id` differs (including when unset on legacy caches),
 * clears user storage while keeping UI-only keys (e.g. theme), then stores `userId`.
 * Returns true if storage was cleared.
 */
export function syncActiveUserStorage(
  userId: string,
  storage?: Storage | null,
): boolean {
  const target = storage ?? getDefaultStorage();
  if (!target || !userId.trim()) return false;

  let storedUserId: string | null;
  try {
    storedUserId = target.getItem(ACTIVE_USER_STORAGE_KEY);
  } catch {
    return false;
  }

  if (storedUserId !== userId) {
    clearContextaStorage(target);
    try {
      target.setItem(ACTIVE_USER_STORAGE_KEY, userId);
    } catch {
      // Ignore storage errors (e.g. restricted browsing modes or quota).
    }
    return true;
  }

  return false;
}
