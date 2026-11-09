import type { Role } from './roles';

/** Header required on every state-changing request (CSRF defence, ADR 0011). */
export const CLIENT_HEADER = 'x-alarina-client';
export const CLIENT_HEADER_VALUE = 'web';

export const SESSION_COOKIE = 'alarina_session';

/** Neutral response for OTP requests — identical whether or not an account exists. */
export interface OtpRequestResponse {
  message: string;
  resendAfterSeconds: number;
}

export interface MeResponse {
  id: string;
  preferredName: string | null;
  phoneMasked: string;
  roles: Role[];
  createdAt: string;
}

export interface SessionSummary {
  id: string;
  deviceLabel: string | null;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}

export interface ApiErrorBody {
  statusCode: number;
  error: string;
  message: string;
  code?: string;
}
