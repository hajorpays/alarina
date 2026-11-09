import { HttpException, HttpStatus } from '@nestjs/common';

/** Stable, client-facing error codes. Messages are written for end users and leak nothing internal. */
export type ErrorCode =
  | 'INVALID_PHONE'
  | 'OTP_RATE_LIMITED'
  | 'OTP_INVALID'
  | 'OTP_DELIVERY_FAILED'
  | 'CONSENT_REQUIRED'
  | 'ACCOUNT_UNAVAILABLE'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CSRF_HEADER_MISSING'
  | 'ROLE_NOT_GRANTABLE'
  | 'SELF_LOCKOUT';

export class AppError extends HttpException {
  constructor(
    status: HttpStatus,
    readonly code: ErrorCode,
    message: string,
    readonly extra?: Record<string, unknown>,
  ) {
    super({ code, message, ...extra }, status);
  }
}
