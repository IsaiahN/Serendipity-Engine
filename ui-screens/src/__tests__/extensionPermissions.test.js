/**
 * Tests for extension host-permission handling: origin patterns and the
 * runtime chrome.permissions.request bridge (no-ops outside the extension).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  isExtensionContext,
  originPattern,
  requestHostPermission,
} from '../lib/extensionPermissions';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('originPattern', () => {
  it('builds a match pattern from a URL origin', () => {
    expect(originPattern('https://my.endpoint.example/v1/chat/completions'))
      .toBe('https://my.endpoint.example/*');
  });

  it('drops the port, matching Chrome match-pattern semantics', () => {
    expect(originPattern('http://localhost:11434/api/chat')).toBe('http://localhost/*');
    expect(originPattern('http://127.0.0.1:1234/v1/models')).toBe('http://127.0.0.1/*');
  });

  it('returns null for unusable input', () => {
    expect(originPattern('')).toBeNull();
    expect(originPattern('not a url')).toBeNull();
  });
});

describe('requestHostPermission', () => {
  it('is a no-op outside the extension', async () => {
    expect(isExtensionContext()).toBe(false);
    await expect(requestHostPermission('https://example.com/v1')).resolves.toBe(true);
  });

  it('requests only the origin pattern inside the extension', async () => {
    const request = vi.fn(async () => true);
    vi.stubGlobal('chrome', { permissions: { request } });

    expect(isExtensionContext()).toBe(true);
    await expect(requestHostPermission('https://my.endpoint.example/v1/chat/completions'))
      .resolves.toBe(true);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith({ origins: ['https://my.endpoint.example/*'] });
  });

  it('reports a declined prompt as false', async () => {
    vi.stubGlobal('chrome', { permissions: { request: vi.fn(async () => false) } });
    await expect(requestHostPermission('https://denied.example/v1')).resolves.toBe(false);
  });
});
