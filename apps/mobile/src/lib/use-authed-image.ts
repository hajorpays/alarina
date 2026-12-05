import { useEffect, useState } from 'react';
import { CLIENT_HEADER, CLIENT_HEADER_VALUE_NATIVE } from '@alarina/shared';
import { IS_WEB, tokenStore } from './api';
import { API_URL } from './config';

export type AuthedImageSource = { uri: string; headers?: Record<string, string>; cacheKey: string };

/**
 * An image source for a protected API route (member photos, ADR 0027). The session token goes in
 * a header, never in the URL. `version` changes the cache key when the photo changes.
 * Pair with `cachePolicy="memory"` so photos are never written to the phone's disk cache.
 */
export function useAuthedImage(path: string | null, version?: string | null): AuthedImageSource | null {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void tokenStore.get().then((t) => {
      if (live) setToken(t);
    });
    return () => {
      live = false;
    };
  }, []);
  // Web: the browser sends the httpOnly session cookie with the image request itself.
  if (path && IS_WEB) return { uri: `${API_URL}/api/v1${path}`, cacheKey: `${path}#${version ?? ''}` };
  if (!path || !token) return null;
  return {
    uri: `${API_URL}/api/v1${path}`,
    headers: { Authorization: `Bearer ${token}`, [CLIENT_HEADER]: CLIENT_HEADER_VALUE_NATIVE },
    cacheKey: `${path}#${version ?? ''}`,
  };
}
