const CONTEXTA_STORAGE_PREFIX = "contexta_";

/**
 * Removes every `contexta_*` key from localStorage on sign-out or account deletion
 * so user chats, documents, prompts, skills, and cached snippets do not persist across sessions.
 */
export function clearContextaStorage(storage?: Storage | null): void {
  const target =
    storage ?? (typeof window !== "undefined" ? window.localStorage : null);
  if (!target) return;

  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < target.length; i += 1) {
      const key = target.key(i);
      if (key && key.startsWith(CONTEXTA_STORAGE_PREFIX)) {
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
