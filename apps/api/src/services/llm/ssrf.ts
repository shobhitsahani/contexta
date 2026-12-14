/**
 * SSRF guard for user-supplied OpenAI-compatible base URLs.
 *
 * A BYOK base URL makes the API server issue requests to a host the user chose.
 * Without a guard, that is a direct path to localhost, cloud metadata and the
 * private network. We validate the literal host and every DNS answer, and
 * refuse URL credentials, query strings and fragments.
 */

import { lookup } from 'node:dns/promises';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';
import { Readable, type Transform } from 'node:stream';
import {
  constants as zlibConstants,
  createBrotliDecompress,
  createGunzip,
  createInflate,
} from 'node:zlib';

export class UnsafeBaseUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsafeBaseUrlError';
  }
}

export interface SafeBaseUrlOptions {
  /** Allow plain http only for localhost (explicit opt-in for unit tests). Defaults to false. */
  allowInsecureLocalhost?: boolean;
  /** Injectable for tests; defaults to dns.promises.lookup. */
  resolve?: (hostname: string) => Promise<string[]>;
}

export interface PinnedRequestParams {
  url: URL;
  hostname: string;
  resolvedIp: string;
  family: 4 | 6;
  method: string;
  headers: Record<string, string>;
  body?: Buffer;
  signal?: AbortSignal;
  redirect: 'error';
}

export interface SafeFetchOptions {
  /** Allow http/https localhost targets (dev-only opt-in). Defaults to false. */
  allowInsecureLocalhost?: boolean | (() => boolean);
  /** Injectable DNS resolver for tests; defaults to dns.promises.lookup. */
  resolve?: (hostname: string) => Promise<string[]>;
  /** Injectable transport for unit tests; defaults to Node http/https request pinned to resolvedIp. */
  sendRequest?: (params: PinnedRequestParams) => Promise<Response>;
}

interface SafeOutboundTarget {
  url: URL;
  hostname: string;
  resolvedIp: string;
  family: 4 | 6;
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

function ipv4ToHex(parts: number[]): [number, number] {
  return [((parts[0]! << 8) | parts[1]!) >>> 0, ((parts[2]! << 8) | parts[3]!) >>> 0];
}

function parseIpv6ToHextets(address: string): number[] | null {
  const withoutZone = address.toLowerCase().split('%')[0] ?? '';
  if (!withoutZone) return null;

  let head = withoutZone;
  let embedded: [number, number] | null = null;
  if (withoutZone.includes('.')) {
    const lastColon = withoutZone.lastIndexOf(':');
    if (lastColon === -1) return null;
    const ipv4Parts = parseIpv4(withoutZone.slice(lastColon + 1));
    if (!ipv4Parts) return null;
    embedded = ipv4ToHex(ipv4Parts);
    head = withoutZone.slice(0, lastColon);
    if (head.endsWith(':')) {
      const halves = withoutZone.slice(0, lastColon + 1).split('::');
      if (halves.length !== 2) return null;
      const left = halves[0] ? halves[0].split(':') : [];
      const right = halves[1] ? halves[1].split(':').filter(Boolean) : [];
      const totalGroups = left.length + right.length + 2;
      if (totalGroups > 8) return null;
      const parsed: number[] = [];
      for (const g of left) {
        if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
        parsed.push(parseInt(g, 16));
      }
      for (let i = 0; i < 8 - totalGroups; i += 1) parsed.push(0);
      for (const g of right) {
        if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
        parsed.push(parseInt(g, 16));
      }
      parsed.push(embedded[0], embedded[1]);
      return parsed;
    }
  }

  const targetLen = embedded ? 6 : 8;
  const halves = head.split('::');
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  if (halves.length === 1 && left.length !== targetLen) return null;
  const missing = targetLen - (left.length + right.length);
  if (halves.length === 2 && missing < 0) return null;

  const hextets: number[] = [];
  for (const g of left) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    hextets.push(parseInt(g, 16));
  }
  if (halves.length === 2) {
    for (let i = 0; i < missing; i += 1) hextets.push(0);
  }
  for (const g of right) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    hextets.push(parseInt(g, 16));
  }
  if (embedded) hextets.push(embedded[0], embedded[1]);
  return hextets.length === 8 ? hextets : null;
}

function hextetsToIpv4(hi: number, lo: number): string {
  return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
}

export function isPrivateIpv6(address: string): boolean {
  const h = parseIpv6ToHextets(address);
  if (!h) {
    const value = address.toLowerCase().split('%')[0] ?? '';
    return value === '::' || value === '::1';
  }

  const allZeroPrefix5 = h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0;
  // :: (unspecified) and ::1 (loopback)
  if (allZeroPrefix5 && h[5] === 0 && h[6] === 0 && (h[7] === 0 || h[7] === 1)) {
    return true;
  }
  // fe80::/10 link-local
  if ((h[0]! & 0xffc0) === 0xfe80) return true;
  // fc00::/7 unique local (ULA)
  if ((h[0]! & 0xfe00) === 0xfc00) return true;
  // ff00::/8 multicast
  if ((h[0]! & 0xff00) === 0xff00) return true;
  // IPv4-mapped (::ffff:0:0/96) and IPv4-compatible (::/96)
  if (allZeroPrefix5 && (h[5] === 0xffff || h[5] === 0)) {
    return isPrivateIpv4(hextetsToIpv4(h[6]!, h[7]!));
  }
  // IPv4-translated (::ffff:0:0:0/96)
  if (h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0xffff && h[5] === 0) {
    return isPrivateIpv4(hextetsToIpv4(h[6]!, h[7]!));
  }
  // NAT64 (64:ff9b::/96)
  if (h[0] === 0x0064 && h[1] === 0xff9b && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0) {
    return isPrivateIpv4(hextetsToIpv4(h[6]!, h[7]!));
  }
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

const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308]);

async function resolveSafeTarget(
  raw: string,
  options: SafeBaseUrlOptions & { allowQueryOrHash?: boolean } = {},
): Promise<SafeOutboundTarget> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeBaseUrlError('Enter a valid base URL, for example https://api.example.com/v1.');
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new UnsafeBaseUrlError('The base URL must use https.');
  }

  const hostname = url.hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.+$/, '');
  if (!hostname) {
    throw new UnsafeBaseUrlError('Enter a valid base URL, for example https://api.example.com/v1.');
  }
  const localhost =
    hostname === 'localhost' || hostname === '::1' || hostname === '127.0.0.1';

  const allowLocal = Boolean(options.allowInsecureLocalhost && localhost);
  if (url.protocol === 'http:' && !allowLocal) {
    throw new UnsafeBaseUrlError('The base URL must use https.');
  }

  if (url.username || url.password) {
    throw new UnsafeBaseUrlError('Do not put credentials in the base URL.');
  }
  if (!options.allowQueryOrHash && (url.search || url.hash)) {
    throw new UnsafeBaseUrlError('The base URL cannot contain a query string or fragment.');
  }
  if (
    !allowLocal &&
    (BLOCKED_HOSTNAMES.has(hostname) ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal'))
  ) {
    throw new UnsafeBaseUrlError('That host is not allowed.');
  }

  if (allowLocal) {
    const resolvedIp = hostname === 'localhost' ? '127.0.0.1' : hostname;
    return {
      url,
      hostname,
      resolvedIp,
      family: isIP(resolvedIp) === 6 ? 6 : 4,
    };
  }

  const directFamily = isIP(hostname);
  if (directFamily) {
    if (isPrivateAddress(hostname)) {
      throw new UnsafeBaseUrlError('Private and loopback addresses are not allowed.');
    }
    return {
      url,
      hostname,
      resolvedIp: hostname,
      family: directFamily === 6 ? 6 : 4,
    };
  }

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

  const resolvedIp = addresses[0]!;
  const resolvedFamily = isIP(resolvedIp);
  if (!resolvedFamily) {
    throw new UnsafeBaseUrlError('That host could not be resolved.');
  }
  return {
    url,
    hostname,
    resolvedIp,
    family: resolvedFamily === 6 ? 6 : 4,
  };
}

/**
 * Validates and normalizes a base URL. Throws `UnsafeBaseUrlError` with a
 * user-safe message. Returns the URL without a trailing slash.
 */
export async function assertSafeBaseUrl(
  raw: string,
  options: SafeBaseUrlOptions = {},
): Promise<string> {
  const { url } = await resolveSafeTarget(raw, {
    ...options,
    allowQueryOrHash: false,
  });
  const normalized = url.toString();
  return normalized.endsWith('/') ? normalized.slice(0, -1) : normalized;
}

function createDecoderForEncoding(encoding: string): Transform | null {
  switch (encoding) {
    case 'gzip':
    case 'x-gzip':
      return createGunzip({ flush: zlibConstants.Z_SYNC_FLUSH });
    case 'deflate':
      return createInflate({ flush: zlibConstants.Z_SYNC_FLUSH });
    case 'br':
      return createBrotliDecompress();
    default:
      return null;
  }
}

function maybeDecompressResponse(res: Readable, responseHeaders: Headers): Readable {
  const rawEncoding = responseHeaders.get('content-encoding');
  if (!rawEncoding) return res;

  const encodings = rawEncoding
    .split(',')
    .map((token) => token.trim().toLowerCase())
    .filter((token) => token.length > 0 && token !== 'identity');
  if (encodings.length === 0) return res;

  const decoders: Transform[] = [];
  for (const encoding of [...encodings].reverse()) {
    const decoder = createDecoderForEncoding(encoding);
    if (!decoder) {
      for (const created of decoders) created.destroy();
      return res;
    }
    decoders.push(decoder);
  }

  let current: Readable = res;
  for (const decoder of decoders) {
    const upstream = current;
    upstream.on('error', (err) => {
      if (!decoder.destroyed) decoder.destroy(err);
    });
    decoder.on('close', () => {
      if (!upstream.destroyed) upstream.destroy();
    });
    current = upstream.pipe(decoder);
  }

  responseHeaders.delete('content-encoding');
  responseHeaders.delete('content-length');
  return current;
}

async function sendPinnedRequest(params: PinnedRequestParams): Promise<Response> {
  return await new Promise<Response>((resolveResponse, rejectResponse) => {
    const isHttp = params.url.protocol === 'http:';
    const port = params.url.port
      ? Number(params.url.port)
      : isHttp
        ? 80
        : 443;
    const path = `${params.url.pathname}${params.url.search}`;
    const headers: Record<string, string> = {
      ...params.headers,
      host: params.url.host,
      'accept-encoding': 'identity',
    };
    if (params.body && !headers['content-length']) {
      headers['content-length'] = String(params.body.byteLength);
    }

    let settled = false;
    const fail = (error: unknown) => {
      if (settled) return;
      settled = true;
      rejectResponse(error);
    };

    const pinnedLookup = (
      _host: string,
      opts: { all?: boolean },
      cb: (...args: unknown[]) => void,
    ) => {
      if (opts && opts.all) {
        cb(null, [{ address: params.resolvedIp, family: params.family }]);
      } else {
        cb(null, params.resolvedIp, params.family);
      }
    };

    const onResponse = (res: IncomingMessage) => {
      const status = res.statusCode ?? 500;
      if (REDIRECT_STATUS_CODES.has(status)) {
        res.resume();
        req.destroy();
        fail(new UnsafeBaseUrlError('Redirects are not allowed for custom endpoints.'));
        return;
      }

      const responseHeaders = new Headers();
      for (const [key, value] of Object.entries(res.headers)) {
        if (value === undefined) continue;
        if (Array.isArray(value)) {
          for (const entry of value) responseHeaders.append(key, entry);
        } else {
          responseHeaders.set(key, value);
        }
      }

      const webBody =
        params.method === 'HEAD' || status === 204 || status === 304
          ? null
          : (Readable.toWeb(
              maybeDecompressResponse(res, responseHeaders),
            ) as ReadableStream<Uint8Array>);

      settled = true;
      resolveResponse(
        new Response(webBody, {
          status,
          statusText: res.statusMessage ?? '',
          headers: responseHeaders,
        }),
      );
    };

    const baseRequestOptions = {
      host: params.resolvedIp,
      port,
      path,
      method: params.method,
      family: params.family,
      headers,
      signal: params.signal,
      // Never allow Node to run another DNS lookup between check and connect.
      lookup: pinnedLookup as never,
    };

    const req = isHttp
      ? httpRequest(baseRequestOptions, onResponse)
      : httpsRequest(
          {
            ...baseRequestOptions,
            servername: isIP(params.hostname) ? undefined : params.hostname,
          },
          onResponse,
        );

    req.on('error', fail);
    if (params.body && params.body.byteLength > 0) {
      req.write(params.body);
    }
    req.end();
  });
}

/**
 * Returns a `fetch`-compatible function for outbound BYOK requests that validates
 * the target, resolves DNS on every call, pins TCP connection to the resolved IP,
 * and rejects redirects.
 */
export function createSafeFetch(options: SafeFetchOptions = {}): typeof fetch {
  const sendRequest = options.sendRequest ?? sendPinnedRequest;

  return async (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const requestUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    const allowInsecureLocalhost =
      typeof options.allowInsecureLocalhost === 'function'
        ? options.allowInsecureLocalhost()
        : Boolean(options.allowInsecureLocalhost);

    const target = await resolveSafeTarget(requestUrl, {
      allowInsecureLocalhost,
      resolve: options.resolve,
      allowQueryOrHash: true,
    });

    const method = (
      init?.method ??
      (input instanceof Request ? input.method : 'GET')
    ).toUpperCase();

    const mergedHeaders = new Headers(
      input instanceof Request ? input.headers : undefined,
    );
    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => {
        mergedHeaders.set(key, value);
      });
    }

    const headers: Record<string, string> = {};
    mergedHeaders.forEach((value, key) => {
      headers[key] = value;
    });

    let body: Buffer | undefined;
    const rawBody =
      init?.body !== undefined
        ? init.body
        : input instanceof Request
          ? input.body
          : undefined;
    if (rawBody != null && method !== 'GET' && method !== 'HEAD') {
      body =
        typeof rawBody === 'string'
          ? Buffer.from(rawBody, 'utf8')
          : Buffer.from(await new Response(rawBody).arrayBuffer());
    }

    const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);

    const response = await sendRequest({
      url: target.url,
      hostname: target.hostname,
      resolvedIp: target.resolvedIp,
      family: target.family,
      method,
      headers,
      body,
      signal,
      redirect: 'error',
    });

    if (REDIRECT_STATUS_CODES.has(response.status)) {
      throw new UnsafeBaseUrlError('Redirects are not allowed for custom endpoints.');
    }

    return response;
  };
}
