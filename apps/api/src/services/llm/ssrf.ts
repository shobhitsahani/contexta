/**
 * SSRF guard for user-supplied OpenAI-compatible base URLs.
 *
 * A BYOK base URL makes the API server issue requests to a host the user chose.
 * Without a guard, that is a direct path to localhost, cloud metadata and the
 * private network. We validate the literal host and every DNS answer, and
 * refuse URL credentials, query strings and fragments.
 */

import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export class UnsafeBaseUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsafeBaseUrlError';
  }
}

export interface SafeBaseUrlOptions {
  /** Allow plain http only for localhost (development). Defaults to false. */
  allowInsecureLocalhost?: boolean;
  /** Injectable for tests; defaults to dns.promises.lookup. */
  resolve?: (hostname: string) => Promise<string[]>;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata',
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
  'instance-data.ec2.internal',
]);

function parseIpv4(address: string): number[] | null {
  const parts = address.split('.');
  if (parts.length !== 4) return null;
  const numbers = parts.map((part) => Number(part));
  if (numbers.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return null;
  }
  return numbers;
}

export function isPrivateIpv4(address: string): boolean {
  const parts = parseIpv4(address);
  if (!parts) return false;
  const [a, b] = parts;

  if (a === 0) return true; // "this" network
  if (a === 10) return true; // private
  if (a === 127) return true; // loopback
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // private
  if (a === 192 && b === 168) return true; // private
  if (a === 100 && b >= 64 && b <= 127) return true; // carrier-grade NAT
  if (a === 192 && b === 0) return true; // IETF protocol assignments
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a >= 224) return true; // multicast + reserved + broadcast
  return false;
}

export function isPrivateIpv6(address: string): boolean {
  const value = address.toLowerCase().split('%')[0];

  if (value === '::' || value === '::1') return true;
  if (value.startsWith('fe8') || value.startsWith('fe9') || value.startsWith('fea') || value.startsWith('feb')) {
    return true; // link-local fe80::/10
  }
  if (value.startsWith('fc') || value.startsWith('fd')) return true; // unique local
  if (value.startsWith('ff')) return true; // multicast

  // IPv4-mapped (::ffff:127.0.0.1) and IPv4-compatible forms.
  const mapped = value.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIpv4(mapped[1]);
  return false;
}

export function isPrivateAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return isPrivateIpv4(address);
  if (family === 6) return isPrivateIpv6(address);
  return false;
}

async function defaultResolve(hostname: string): Promise<string[]> {
  const results = await lookup(hostname, { all: true, verbatim: true });
  return results.map((result) => result.address);
}

/**
 * Validates and normalizes a base URL. Throws `UnsafeBaseUrlError` with a
 * user-safe message. Returns the URL without a trailing slash.
 */
export async function assertSafeBaseUrl(
  raw: string,
  options: SafeBaseUrlOptions = {},
): Promise<string> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeBaseUrlError('Enter a valid base URL, for example https://api.example.com/v1.');
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new UnsafeBaseUrlError('The base URL must use https.');
  }

  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const localhost =
    hostname === 'localhost' || hostname === '::1' || hostname === '127.0.0.1';

  if (url.protocol === 'http:') {
    if (!(options.allowInsecureLocalhost && localhost)) {
      throw new UnsafeBaseUrlError('The base URL must use https.');
    }
  }

  if (url.username || url.password) {
    throw new UnsafeBaseUrlError('Do not put credentials in the base URL.');
  }
  if (url.search || url.hash) {
    throw new UnsafeBaseUrlError('The base URL cannot contain a query string or fragment.');
  }
  const allowLocal = Boolean(options.allowInsecureLocalhost && localhost);
  if (
    !allowLocal &&
    (BLOCKED_HOSTNAMES.has(hostname) ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal'))
  ) {
    throw new UnsafeBaseUrlError('That host is not allowed.');
  }

  if (allowLocal) {
    // Development-only Ollama/LM Studio endpoint. Production never sets this.
  } else if (isIP(hostname)) {
    if (isPrivateAddress(hostname)) {
      throw new UnsafeBaseUrlError('Private and loopback addresses are not allowed.');
    }
  } else {
    if (!hostname.includes('.')) {
      throw new UnsafeBaseUrlError('Use a public hostname.');
    }
    let addresses: string[];
    try {
      addresses = await (options.resolve ?? defaultResolve)(hostname);
    } catch {
      throw new UnsafeBaseUrlError('That host could not be resolved.');
    }
    if (addresses.length === 0) {
      throw new UnsafeBaseUrlError('That host could not be resolved.');
    }
    if (addresses.some((address) => isPrivateAddress(address))) {
      throw new UnsafeBaseUrlError('That host resolves to a private address.');
    }
  }

  const normalized = url.toString();
  return normalized.endsWith('/') ? normalized.slice(0, -1) : normalized;
}
