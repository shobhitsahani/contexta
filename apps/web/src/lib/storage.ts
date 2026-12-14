const CONTEXTA_STORAGE_PREFIX = "contexta_";
const EXTRA_USER_STORAGE_KEYS = new Set(["contexta-preferences"]);
const clearListeners = new Set<() => void>();

/** Subscribes to full user-storage clears (sign-out, account deletion, 401 redirect). */
export function onContextaStorageCleared(listener: () => void): () => void {
  clearListeners.add(listener);
  return () => {
    clearListeners.delete(listener);
  };
}

/**
 * Removes every `contexta_*` key and user preference data (`contexta-preferences`)
 * from localStorage on sign-out, account deletion, or 401 redirect while leaving
 * UI-only preferences such as theme intact.
 */
export function clearContextaStorage(storage?: Storage | null): void {
  const defaultStorage =
    typeof window !== "undefined" ? window.localStorage : null;
  const target = storage ?? defaultStorage;
  if (storage === undefined || storage === null || storage === defaultStorage) {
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
