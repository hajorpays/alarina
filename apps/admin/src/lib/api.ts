import { CLIENT_HEADER, CLIENT_HEADER_VALUE, type ApiErrorBody } from '@alarina/shared';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    message: string,
    readonly body: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const NETWORK_MESSAGE = "We couldn't reach MyAlárinà. Check your connection and try again.";

/**
 * Same-origin API client. Credentials stay in an HttpOnly cookie; the custom header satisfies
 * the API's CSRF check. Business rules live in the API — this only transports.
 */
export async function api<T>(
  path: string,
  init: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method: init.method ?? 'GET',
      credentials: 'same-origin',
      headers: {
        [CLIENT_HEADER]: CLIENT_HEADER_VALUE,
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, 'NETWORK', NETWORK_MESSAGE, {});
  }

  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const body = data as Partial<ApiErrorBody>;
    // A 5xx without our JSON error body means the request never reached the API (the proxy
    // could not connect, e.g. during a restart or deploy), not that the action itself failed.
    const unreachable = res.status >= 500 && typeof body.message !== 'string';
    throw new ApiError(
      res.status,
      unreachable ? 'UNAVAILABLE' : body.code,
      unreachable
        ? 'MyAlárinà is taking a moment to respond. Please try again in a few seconds.'
        : typeof body.message === 'string'
          ? body.message
          : 'Something went wrong. Please try again.',
      data,
    );
  }
  return data as T;
}
