import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { brotliCompressSync, constants as zlibConstants, createGzip, deflateSync, gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { httpsRequestMock } = vi.hoisted(() => ({
  httpsRequestMock: vi.fn(),
}));

vi.mock('node:https', () => ({
  request: httpsRequestMock,
}));

import { createSafeFetch, UnsafeBaseUrlError } from '../../src/services/llm/ssrf.js';

describe('SSRF safeFetch default HTTPS pinned transport', () => {
  afterEach(() => {
    httpsRequestMock.mockReset();
  });

  it('connects directly to the resolved IP, preserves Host/SNI, and pins lookup', async () => {
    let capturedOptions: Record<string, unknown> | undefined;

    httpsRequestMock.mockImplementation((options: Record<string, unknown>, onResponse: (res: unknown) => void) => {
      capturedOptions = options;
      const req = new EventEmitter() as EventEmitter & {
        write: ReturnType<typeof vi.fn>;
        end: () => void;
        destroy: ReturnType<typeof vi.fn>;
      };
      req.write = vi.fn();
      req.destroy = vi.fn();
      req.end = () => {
        const res = Object.assign(new PassThrough(), {
          statusCode: 200,
          statusMessage: 'OK',
          headers: { 'content-type': 'application/json' },
        });
        onResponse(res);
        res.end('{"data":[]}');
      };
      return req;
    });

    const safeFetch = createSafeFetch({
      resolve: async () => ['93.184.216.34'],
    });

    const response = await safeFetch('https://api.example.com:8443/v1/models', {
      method: 'GET',
      headers: { Authorization: 'Bearer tok' },
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: [] });
    expect(capturedOptions).toMatchObject({
      host: '93.184.216.34',
      port: 8443,
      path: '/v1/models',
      method: 'GET',
      family: 4,
      servername: 'api.example.com',
      headers: expect.objectContaining({
        host: 'api.example.com:8443',
        authorization: 'Bearer tok',
      }),
    });

    const lookupFn = capturedOptions?.lookup as (
      host: string,
      opts: { all?: boolean },
      cb: (err: Error | null, addr: unknown, fam?: number) => void,
    ) => void;
    let resolvedViaLookup: unknown;
    lookupFn('api.example.com', {}, (_err, addr, fam) => {
      resolvedViaLookup = { addr, fam };
    });
    expect(resolvedViaLookup).toEqual({ addr: '93.184.216.34', fam: 4 });
  });

  it('destroys the request and rejects with UnsafeBaseUrlError on 3xx redirects', async () => {
    const destroySpy = vi.fn();

    httpsRequestMock.mockImplementation((_options: Record<string, unknown>, onResponse: (res: unknown) => void) => {
      const req = new EventEmitter() as EventEmitter & {
        write: ReturnType<typeof vi.fn>;
        end: () => void;
        destroy: ReturnType<typeof vi.fn>;
      };
      req.write = vi.fn();
      req.destroy = destroySpy;
      req.end = () => {
        const res = Object.assign(new PassThrough(), {
          statusCode: 302,
          statusMessage: 'Found',
          headers: { location: 'http://169.254.169.254/latest/meta-data/' },
        });
        onResponse(res);
        res.end();
      };
      return req;
    });

    const safeFetch = createSafeFetch({
      resolve: async () => ['93.184.216.34'],
    });

    await expect(
      safeFetch('https://api.example.com/v1/models'),
    ).rejects.toBeInstanceOf(UnsafeBaseUrlError);
    expect(destroySpy).toHaveBeenCalled();
  });

  it('sends accept-encoding: identity by default', async () => {
    let capturedHeaders: Record<string, string> | undefined;

    httpsRequestMock.mockImplementation((options: Record<string, unknown>, onResponse: (res: unknown) => void) => {
      capturedHeaders = options.headers as Record<string, string>;
      const req = new EventEmitter() as EventEmitter & {
        write: ReturnType<typeof vi.fn>;
        end: () => void;
        destroy: ReturnType<typeof vi.fn>;
      };
      req.write = vi.fn();
      req.destroy = vi.fn();
      req.end = () => {
        const res = Object.assign(new PassThrough(), {
          statusCode: 200,
          statusMessage: 'OK',
          headers: { 'content-type': 'application/json' },
        });
        onResponse(res);
        res.end('{"ok":true}');
      };
      return req;
    });

    const safeFetch = createSafeFetch({
      resolve: async () => ['93.184.216.34'],
    });
    const response = await safeFetch('https://api.example.com/v1/models', {
      headers: { 'Accept-Encoding': 'gzip, br' },
    });
    expect(await response.json()).toEqual({ ok: true });
    expect(capturedHeaders?.['accept-encoding']).toBe('identity');
  });

  it.each([
    ['gzip', (buf: Buffer) => gzipSync(buf)],
    ['deflate', (buf: Buffer) => deflateSync(buf)],
    ['br', (buf: Buffer) => brotliCompressSync(buf)],
  ])('decompresses %s JSON responses and strips content-encoding and content-length', async (encoding, compress) => {
    const payload = { ok: true, encoding };
    const compressed = compress(Buffer.from(JSON.stringify(payload), 'utf8'));

    httpsRequestMock.mockImplementation((_options: Record<string, unknown>, onResponse: (res: unknown) => void) => {
      const req = new EventEmitter() as EventEmitter & {
        write: ReturnType<typeof vi.fn>;
        end: () => void;
        destroy: ReturnType<typeof vi.fn>;
      };
      req.write = vi.fn();
      req.destroy = vi.fn();
      req.end = () => {
        const res = Object.assign(new PassThrough(), {
          statusCode: 200,
          statusMessage: 'OK',
          headers: {
            'content-type': 'application/json',
            'content-encoding': encoding,
            'content-length': String(compressed.length),
          },
        });
        onResponse(res);
        res.end(compressed);
      };
      return req;
    });

    const safeFetch = createSafeFetch({
      resolve: async () => ['93.184.216.34'],
    });
    const response = await safeFetch('https://api.example.com/v1/chat/completions', {
      method: 'POST',
      body: '{}',
    });

    expect(response.headers.get('content-encoding')).toBeNull();
    expect(response.headers.get('content-length')).toBeNull();
    expect(await response.json()).toEqual(payload);
  });

  it('streams gzip-encoded SSE responses chunk by chunk without buffering until end', async () => {
    let rawRes: PassThrough | undefined;

    httpsRequestMock.mockImplementation((_options: Record<string, unknown>, onResponse: (res: unknown) => void) => {
      const req = new EventEmitter() as EventEmitter & {
        write: ReturnType<typeof vi.fn>;
        end: () => void;
        destroy: ReturnType<typeof vi.fn>;
      };
      req.write = vi.fn();
      req.destroy = vi.fn();
      req.end = () => {
        rawRes = new PassThrough();
        const res = Object.assign(rawRes, {
          statusCode: 200,
          statusMessage: 'OK',
          headers: {
            'content-type': 'text/event-stream',
            'content-encoding': 'gzip',
          },
        });
        onResponse(res);
      };
      return req;
    });

    const safeFetch = createSafeFetch({
      resolve: async () => ['93.184.216.34'],
    });

    const gzip = createGzip();
    gzip.on('data', (chunk) => {
      rawRes?.write(chunk);
    });
    gzip.on('end', () => {
      rawRes?.end();
    });

    const response = await safeFetch('https://api.example.com/v1/chat/completions', {
      method: 'POST',
      body: '{}',
    });

    const reader = response.body!.getReader();
    const decoder = new TextDecoder();

    gzip.write('data: {"delta":"one"}\n\n');
    await new Promise<void>((resolve) => gzip.flush(zlibConstants.Z_SYNC_FLUSH, () => resolve()));

    const first = await reader.read();
    expect(first.done).toBe(false);
    expect(decoder.decode(first.value)).toContain('data: {"delta":"one"}');

    gzip.write('data: {"delta":"two"}\n\n');
    gzip.end();

    let rest = '';
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      rest += decoder.decode(next.value, { stream: true });
    }
    expect(rest).toContain('data: {"delta":"two"}');
  });

  it('defaults port to 443 for https URLs without an explicit port', async () => {
    let capturedPort: unknown;

    httpsRequestMock.mockImplementation((options: Record<string, unknown>, onResponse: (res: unknown) => void) => {
      capturedPort = options.port;
      const req = new EventEmitter() as EventEmitter & {
        write: ReturnType<typeof vi.fn>;
        end: () => void;
        destroy: ReturnType<typeof vi.fn>;
      };
      req.write = vi.fn();
      req.destroy = vi.fn();
      req.end = () => {
        const res = Object.assign(new PassThrough(), {
          statusCode: 200,
          statusMessage: 'OK',
          headers: { 'content-type': 'application/json' },
        });
        onResponse(res);
        res.end('{"ok":true}');
      };
      return req;
    });

    const safeFetch = createSafeFetch({
      resolve: async () => ['93.184.216.34'],
    });
    const response = await safeFetch('https://api.example.com/v1/models');
    expect(response.status).toBe(200);
    expect(capturedPort).toBe(443);
  });
});
