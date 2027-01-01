import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { CLIENT_HEADER, CLIENT_HEADER_VALUE, CLIENT_HEADER_VALUE_NATIVE, type ApiErrorBody } from '@alarina/shared';
import { API_URL } from './config';
import { reportError, reportProblem } from './telemetry';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const TOKEN_KEY = 'alarina.session';
const NETWORK_MESSAGE = "We couldn't reach MyAlárinà. Check your connection and try again.";

/** A picked photo that can't be opened here (a browser without HEIC, a damaged file). */
export const PHOTO_UNREADABLE = 'We couldn’t open that photo. Try a JPG or PNG, or a screenshot of it.';

/** The web build: the session is the httpOnly cookie the browser sends (ADR 0011). */
export const IS_WEB = Platform.OS === 'web';
const CLIENT = IS_WEB ? CLIENT_HEADER_VALUE : CLIENT_HEADER_VALUE_NATIVE;

/**
 * On the phone the session token lives only in the iOS Keychain / Android Keystore (ADR 0025),
 * readable only while the device is unlocked. It is never logged. On the web there is no token
 * for JavaScript to hold: the browser keeps the httpOnly cookie, so this store is empty there.
 */
export const tokenStore = {
  get: async (): Promise<string | null> => (IS_WEB ? null : SecureStore.getItemAsync(TOKEN_KEY)),
  set: async (token: string | undefined): Promise<void> => {
    if (IS_WEB || !token) return;
    await SecureStore.setItemAsync(TOKEN_KEY, token, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  },
  clear: async (): Promise<void> => {
    if (!IS_WEB) await SecureStore.deleteItemAsync(TOKEN_KEY);
  },
};

let onUnauthorized: (() => void) | undefined;
/** The session provider registers here so any 401 signs the app out. */
export function setUnauthorizedHandler(fn: (() => void) | undefined) {
  onUnauthorized = fn;
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Transport only — every business rule and permission check lives in the API. */
export async function api<T>(path: string, init: { method?: Method; body?: unknown } = {}): Promise<T> {
  const token = await tokenStore.get();
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/v1${path}`, {
      method: init.method ?? 'GET',
      headers: {
        [CLIENT_HEADER]: CLIENT,
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      credentials: IS_WEB ? 'include' : undefined,
    });
  } catch {
    throw new ApiError(0, 'NETWORK', NETWORK_MESSAGE);
  }

  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const body = data as Partial<ApiErrorBody>;
    // A staff account in the app (ADR 0054): the API has already ended the session.
    if ((res.status === 401 && (token || IS_WEB)) || body.code === 'STAFF_NOT_IN_APP') onUnauthorized?.();
    throw new ApiError(
      res.status,
      body.code,
      typeof body.message === 'string' ? body.message : 'Something went wrong. Please try again.',
    );
  }
  return data as T;
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  // Not a refusal or a lost connection: something of ours broke, and would otherwise go unheard.
  if (e instanceof Error && !heard.has(e)) {
    heard.add(e);
    reportError(e);
  }
  return 'Something went wrong. Please try again.';
}
const heard = new WeakSet<Error>();

/** A picked file's bytes. Failing here is never the connection, so it says so, and we hear of it. */
export async function readPicked(uri: string, kind: 'PHOTO' | 'VIDEO' | 'VOICE', message = PHOTO_UNREADABLE): Promise<Blob> {
  try {
    return await (await fetch(uri)).blob();
  } catch {
    reportProblem('upload_unreadable', { kind });
    throw new ApiError(0, 'PHOTO_UNREADABLE', message);
  }
}

/**
 * Uploads a JPEG file (already resized and re-encoded on the phone) as a raw body (ADR 0027).
 * Returns the parsed JSON response.
 */
export async function uploadJpeg<T>(path: string, fileUri: string): Promise<T> {
  const token = await tokenStore.get();
  const blob = await readPicked(fileUri, 'PHOTO');
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/v1${path}`, {
      method: 'PUT',
      headers: {
        [CLIENT_HEADER]: CLIENT,
        Accept: 'application/json',
        'Content-Type': 'image/jpeg',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: blob,
      credentials: IS_WEB ? 'include' : undefined,
    });
  } catch {
    throw new ApiError(0, 'NETWORK', NETWORK_MESSAGE);
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const body = data as Partial<ApiErrorBody>;
    // A staff account in the app (ADR 0054): the API has already ended the session.
    if ((res.status === 401 && (token || IS_WEB)) || body.code === 'STAFF_NOT_IN_APP') onUnauthorized?.();
    throw new ApiError(
      res.status,
      body.code,
      typeof body.message === 'string' ? body.message : 'Something went wrong. Please try again.',
    );
  }
  return data as T;
}

/**
 * A small image from the API as base64 (no data: prefix), or null when there is none. Used for
 * the widget's blurred teaser, which the widget can only read as text from the shared App Group.
 */
export async function apiImageBase64(path: string): Promise<string | null> {
  const token = await tokenStore.get();
  try {
    const res = await fetch(`${API_URL}/api/v1${path}`, {
      headers: { [CLIENT_HEADER]: CLIENT, Accept: 'image/jpeg', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      credentials: IS_WEB ? 'include' : undefined,
    });
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const url = typeof reader.result === 'string' ? reader.result : '';
        const i = url.indexOf(',');
        resolve(i >= 0 ? url.slice(i + 1) : null);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}
