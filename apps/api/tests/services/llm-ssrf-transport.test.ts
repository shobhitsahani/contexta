import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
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
});
