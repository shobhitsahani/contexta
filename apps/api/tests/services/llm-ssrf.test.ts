import { describe, expect, it, vi } from 'vitest';
import {
  assertSafeBaseUrl,
  createSafeFetch,
  isPrivateAddress,
  UnsafeBaseUrlError,
} from '../../src/services/llm/ssrf.js';
import { OpenAICompatibleProvider } from '../../src/services/llm/openaiCompatible.js';

const publicResolve = async () => ['93.184.216.34'];

describe('SSRF guard for BYOK base URLs', () => {
  it('accepts a public https endpoint and strips the trailing slash', async () => {
    await expect(
      assertSafeBaseUrl('https://api.example.com/v1/', {
        resolve: publicResolve,
      }),
    ).resolves.toBe('https://api.example.com/v1');
  });

  it.each([
    'http://api.example.com/v1',
    'https://localhost/v1',
    'https://localhost./v1',
    'https://metadata.google.internal./v1',
    'https://foo.local./v1',
    'https://127.0.0.1/v1',
    'https://127.0.0.1./v1',
    'https://10.0.0.5/v1',
    'https://192.168.1.20/v1',
    'https://169.254.169.254/latest',
    'https://[::1]/v1',
    'https://user:pass@api.example.com/v1',
    'https://api.example.com/v1?key=secret',
    'https://api.example.com/v1#fragment',
  ])('rejects %s without invoking DNS resolution', async (url) => {
    const resolve = vi.fn(publicResolve);
    await expect(
      assertSafeBaseUrl(url, { resolve }),
    ).rejects.toBeInstanceOf(UnsafeBaseUrlError);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('rejects a public hostname that resolves to a private address', async () => {
    await expect(
      assertSafeBaseUrl('https://rebind.example.com/v1', {
        resolve: async () => ['10.1.2.3'],
      }),
    ).rejects.toThrow(/private address/i);
  });

  it('allows http://localhost only when explicitly enabled', async () => {
    await expect(
      assertSafeBaseUrl('http://localhost:11434/v1', {
        allowInsecureLocalhost: true,
        resolve: publicResolve,
      }),
    ).resolves.toBe('http://localhost:11434/v1');
  });

  it('classifies private and public IPs', () => {
    expect(isPrivateAddress('127.0.0.1')).toBe(true);
    expect(isPrivateAddress('172.16.0.1')).toBe(true);
    expect(isPrivateAddress('172.32.0.1')).toBe(false);
    expect(isPrivateAddress('8.8.8.8')).toBe(false);
    expect(isPrivateAddress('::1')).toBe(true);
    expect(isPrivateAddress('fe80::1')).toBe(true);
    expect(isPrivateAddress('fd12::1')).toBe(true);
    expect(isPrivateAddress('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateAddress('::ffff:7f00:1')).toBe(true);
    expect(isPrivateAddress('::ffff:169.254.169.254')).toBe(true);
    expect(isPrivateAddress('::ffff:a9fe:a9fe')).toBe(true);
    expect(isPrivateAddress('64:ff9b::169.254.169.254')).toBe(true);
    expect(isPrivateAddress('2606:4700:4700::1111')).toBe(false);
  });

  it('rejects private IPs, localhost, metadata IPs and IPv6 equivalents on outbound fetch', async () => {
    const sendRequest = vi.fn(async () => new Response('{}', { status: 200 }));
    const safeFetch = createSafeFetch({
      resolve: publicResolve,
      sendRequest,
    });

    for (const badUrl of [
      'https://10.0.0.1/v1/chat/completions',
      'https://172.16.0.5/v1/chat/completions',
      'https://192.168.1.10/v1/chat/completions',
      'https://127.0.0.1/v1/chat/completions',
      'https://127.0.0.1./v1/chat/completions',
      'https://localhost/v1/chat/completions',
      'https://localhost./v1/chat/completions',
      'https://metadata.google.internal./v1/chat/completions',
      'https://foo.local./v1/chat/completions',
      'http://localhost:11434/v1/chat/completions',
      'https://169.254.169.254/latest/meta-data/',
      'https://[::1]/v1/chat/completions',
      'https://[fe80::1]/v1/chat/completions',
      'https://[::ffff:127.0.0.1]/v1/chat/completions',
      'https://[::ffff:169.254.169.254]/latest/meta-data/',
    ]) {
      await expect(safeFetch(badUrl, { method: 'POST' })).rejects.toBeInstanceOf(
        UnsafeBaseUrlError,
      );
    }

    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('resolves DNS before each call, pins resolvedIp, and blocks DNS rebinding', async () => {
    let lookupCount = 0;
    const resolve = vi.fn(async () => {
      lookupCount += 1;
      return lookupCount === 1 ? ['93.184.216.34'] : ['169.254.169.254'];
    });
    const sendRequest = vi.fn(async () => new Response('{"ok":true}', { status: 200 }));
    const safeFetch = createSafeFetch({ resolve, sendRequest });

    const first = await safeFetch('https://api.example.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-key' },
      body: JSON.stringify({ model: 'gpt-4o-mini' }),
    });
    expect(first.status).toBe(200);
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(sendRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        hostname: 'api.example.com',
        resolvedIp: '93.184.216.34',
        family: 4,
        redirect: 'error',
      }),
    );

    // Second outbound call resolves DNS again and blocks the rebound metadata IP.
    await expect(
      safeFetch('https://api.example.com/v1/chat/completions', { method: 'POST' }),
    ).rejects.toThrow(/private address/i);
    expect(sendRequest).toHaveBeenCalledTimes(1);
  });

  it('rejects HTTP redirect responses instead of following them', async () => {
    const sendRequest = vi.fn(async () =>
      new Response(null, {
        status: 302,
        headers: { Location: 'https://169.254.169.254/latest' },
      }),
    );
    const safeFetch = createSafeFetch({
      resolve: publicResolve,
      sendRequest,
    });

    await expect(
      safeFetch('https://api.example.com/v1/models'),
    ).rejects.toThrow(/redirect/i);
  });

  it('enforces SSRF and redirect protections inside OpenAICompatibleProvider', async () => {
    const blockedFetch = createSafeFetch({
      resolve: async () => ['127.0.0.1'],
    });
    const provider = new OpenAICompatibleProvider({ fetch: blockedFetch });

    async function consume(baseUrl: string) {
      for await (const _chunk of provider.stream({
        model: 'test-model',
        system: 'sys',
        messages: [{ role: 'user', content: 'hi' }],
        apiKey: 'sk-test-123456',
        baseUrl,
      })) {
        // drain
      }
    }

    await expect(consume('https://169.254.169.254/v1')).rejects.toThrow();
    await expect(consume('https://localhost/v1')).rejects.toThrow();
    await expect(consume('https://rebind.example.com/v1')).rejects.toThrow();

    const redirectProvider = new OpenAICompatibleProvider({
      fetch: createSafeFetch({
        resolve: publicResolve,
        sendRequest: async () =>
          new Response(null, {
            status: 302,
            headers: { Location: 'https://127.0.0.1/secret' },
          }),
      }),
    });
    await expect(
      (async () => {
        for await (const _chunk of redirectProvider.stream({
          model: 'test-model',
          system: 'sys',
          messages: [{ role: 'user', content: 'hi' }],
          apiKey: 'sk-test-123456',
          baseUrl: 'https://api.example.com/v1',
        })) {
          // drain
        }
      })(),
    ).rejects.toThrow();
  });
});
