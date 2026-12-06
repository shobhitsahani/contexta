import type { EmailMessage } from './email.js';

/**
 * Test-only mailbox. Playwright (and integration tests) need the verification
 * link without a real inbox. Messages are kept in memory for the life of the
 * process and the route that reads this store is mounted only when
 * `NODE_ENV === 'test'`.
 */
const messages = new Map<string, EmailMessage>();

export function recordTestEmail(message: EmailMessage): void {
  if (!message.to) return;
  messages.set(message.to.trim().toLowerCase(), message);
}

export function getLastTestEmail(to: string): EmailMessage | null {
  return messages.get(to.trim().toLowerCase()) ?? null;
}

export function clearTestMailbox(): void {
  messages.clear();
}
