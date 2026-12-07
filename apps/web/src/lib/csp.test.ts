import { describe, expect, it } from 'vitest';
import { buildCsp } from './csp';

describe('buildCsp', () => {
  it('allows scripts only by nonce in production, and never inline handlers or eval', () => {
    const csp = buildCsp('abc123', { isDev: false, realtimeOrigin: 'https://api.alarina.example' });
    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-(inline|eval)/);
    expect(csp).toContain("connect-src 'self' https://api.alarina.example wss://api.alarina.example");
    for (const d of ["object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'", 'upgrade-insecure-requests']) {
      expect(csp).toContain(d);
    }
  });

  it('adds eval and hot-reload sockets only in development', () => {
    const csp = buildCsp('n', { isDev: true });
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).toContain("connect-src 'self' ws: wss:");
    expect(csp).not.toContain('upgrade-insecure-requests');
  });
});
