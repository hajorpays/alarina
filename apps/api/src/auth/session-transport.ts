import type { Request, Response } from 'express';
import { CLIENT_HEADER, CLIENT_HEADER_VALUE_NATIVE, SESSION_COOKIE } from '@alarina/shared';
import type { AppConfig } from '../config/env';

/**
 * How a session token travels (ADR 0025).
 *
 * - Web: an httpOnly, SameSite=Lax cookie (ADR 0011). JavaScript never sees the token.
 * - Native app: the token is returned once in the sign-in response body; the app keeps it in
 *   the device keychain/keystore (expo-secure-store) and sends `Authorization: Bearer <token>`.
 *   Bearer requests are not CSRF-prone, because browsers never attach them automatically.
 */
export function isNativeClient(req: Request): boolean {
  return req.header(CLIENT_HEADER) === CLIENT_HEADER_VALUE_NATIVE;
}

const BEARER = /^Bearer ([A-Za-z0-9_-]{20,200})$/;

/** The raw session token from `Authorization: Bearer` (preferred when present) or the cookie. */
export function sessionTokenFrom(req: Request): string | undefined {
  const header = req.header('authorization');
  if (header !== undefined) return BEARER.exec(header)?.[1];
  const cookies = req.cookies as Record<string, string | undefined> | undefined;
  return cookies?.[SESSION_COOKIE];
}

/**
 * Hands a freshly created session to the client. Returns the token only for the native app;
 * web clients get the cookie and an empty object.
 */
export function deliverSession(
  req: Request,
  res: Response,
  token: string,
  config: AppConfig,
  ttlMs: number,
): { sessionToken?: string } {
  if (isNativeClient(req)) return { sessionToken: token };
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: config.env !== 'development' && config.env !== 'test',
    sameSite: 'lax',
    path: '/',
    maxAge: ttlMs,
  });
  return {};
}
