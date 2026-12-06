import { describe, expect, it } from 'vitest';
import {
  assertSafeBaseUrl,
  isPrivateAddress,
  UnsafeBaseUrlError,
} from '../../src/services/llm/ssrf.js';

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
    'https://127.0.0.1/v1',
    'https://10.0.0.5/v1',
    'https://192.168.1.20/v1',
    'https://169.254.169.254/latest',
    'https://[::1]/v1',
    'https://user:pass@api.example.com/v1',
    'https://api.example.com/v1?key=secret',
    'https://api.example.com/v1#fragment',
  ])('rejects %s', async (url) => {
    await expect(
      assertSafeBaseUrl(url, { resolve: publicResolve }),
    ).rejects.toBeInstanceOf(UnsafeBaseUrlError);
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
    expect(isPrivateAddress('fd12::1')).toBe(true);
    expect(isPrivateAddress('2606:4700:4700::1111')).toBe(false);
  });
});
