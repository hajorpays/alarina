import type { Request } from 'express';
import type { Role } from '@alarina/shared';

/** Identity derived from the verified session — the only source of truth for "who is acting". */
export interface AuthContext {
  userId: string;
  sessionId: string;
  roles: Role[];
  /** When this session was created by an OTP sign-in — used for step-up checks. */
  signedInAt: Date;
  /** When this session passed the staff second factor; null if it hasn't (or isn't staff). */
  twoFactorAt: Date | null;
}

/** `id` is attached by pino-http (see AppModule genReqId). */
export interface AppRequest extends Request {
  auth?: AuthContext;
}

export function requestIdOf(req: AppRequest): string | undefined {
  const id: unknown = (req as { id?: unknown }).id;
  return typeof id === 'string' ? id : undefined;
}
