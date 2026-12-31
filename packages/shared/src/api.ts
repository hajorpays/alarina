import type { Role } from './roles';

/** Header required on every state-changing request (CSRF defence, ADR 0011). */
export const CLIENT_HEADER = 'x-alarina-client';
export const CLIENT_HEADER_VALUE = 'web';
/**
 * The native iOS/Android app sends this value instead (ADR 0025). Sign-in then returns the
 * session token in the response body, and later requests carry it as `Authorization: Bearer`.
 */
export const CLIENT_HEADER_VALUE_NATIVE = 'native';

export const SESSION_COOKIE = 'alarina_session';

/** Sign-in and invitation-acceptance response. `sessionToken` is present only for the native app. */
export interface SignInResponse {
  user: MeResponse;
  isNewAccount: boolean;
  sessionToken?: string;
}

/** Neutral response for OTP requests — identical whether or not an account exists. */
export interface OtpRequestResponse {
  message: string;
  resendAfterSeconds: number;
}

export interface MeResponse {
  id: string;
  preferredName: string | null;
  /** An account signs in with an email, a phone, or both (ADR 0023). */
  phoneMasked: string | null;
  emailMasked: string | null;
  roles: Role[];
  /** How this account can sign in besides an email code (ADR 0029). */
  signInMethods: { google: boolean; apple: boolean };
  createdAt: string;
  /** Has a main photo that shows (ADR 0069). Without one, the app asks for it before anything else. */
  hasPhoto: boolean;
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

/** Which contact channels are switched on (ADR 0024). The app hides the phone/SMS options when `sms` is false. */
export interface ContactChannels {
  email: boolean;
  sms: boolean;
  /** "Continue with Google" is configured (ADR 0029). */
  google: boolean;
  /** Sign in with Apple is configured (ADR 0035). The app shows it on iPhone only. */
  apple: boolean;
  /** Plus is on offer (ADR 0065), so the questions before sign-up may mention it (ADR 0082). */
  plus?: boolean;
}

/** Sign in with Apple: a session (the phone gets a token), or a new account waiting for consent. */
export type AppleSignInResponse =
  | { status: 'ok'; sessionToken?: string }
  | { status: 'pending'; pendingToken: string; emailMasked: string };

/** A Google sign-in waiting for the new member's own consent (ADR 0029). */
export interface PendingGoogleSignInView {
  emailMasked: string;
}
