import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from './api';

function mockFetch(status: number, body?: unknown) {
  const fn = vi
    .fn()
    .mockResolvedValue(new Response(body === undefined ? null : JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fn);
  return fn;
}

describe('api client', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends the CSRF client header and same-origin credentials', async () => {
    const fetchFn = mockFetch(200, { ok: true });
    await api('/auth/otp/request', { method: 'POST', body: { phone: '0803' } });
    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/auth/otp/request');
    expect(init.credentials).toBe('same-origin');
    expect((init.headers as Record<string, string>)['x-alarina-client']).toBe('web');
    expect(init.body).toBe(JSON.stringify({ phone: '0803' }));
  });

  it('maps API errors to ApiError with code and user-facing message', async () => {
    mockFetch(422, {
      statusCode: 422,
      code: 'CONSENT_REQUIRED',
      message: 'Please confirm',
      isNewAccount: true,
    });
    const err = await api('/auth/otp/verify', { method: 'POST', body: {} }).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 422, code: 'CONSENT_REQUIRED', message: 'Please confirm' });
    expect((err as ApiError).body.isNewAccount).toBe(true);
  });

  it('returns undefined for 204 responses', async () => {
    mockFetch(204);
    await expect(api('/auth/logout', { method: 'POST' })).resolves.toBeUndefined();
  });

  it('reports network failures without leaking internals', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(api('/auth/me')).rejects.toMatchObject({ code: 'NETWORK' });
  });
});
