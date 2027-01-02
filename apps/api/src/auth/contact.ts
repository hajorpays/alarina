import { HttpStatus } from '@nestjs/common';
import { emailProblem, normalizeEmail, normalizeNigerianPhone } from '@alarina/shared';
import { AppError } from '../common/app-error';

/**
 * Where a sign-in code goes and which account it identifies (ADR 0023). Email is the default
 * for the MVP because it costs nothing per message; phone (SMS) remains available.
 */
export type SignInContact =
  | { kind: 'EMAIL'; value: string } // lower-cased address
  | { kind: 'PHONE'; value: string }; // E.164

/**
 * Exactly one of `email` or `phone` must be given; email wins if both are. A typed address can't
 * carry a "+" (ADR 0079); `verified` is for one Google or Apple already proved.
 */
export function resolveContact(input: { email?: string; phone?: string }, opts: { verified?: boolean } = {}): SignInContact {
  if (input.email !== undefined) {
    const email = normalizeEmail(input.email);
    const problem = opts.verified ? null : emailProblem(input.email);
    if (!email || problem) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'INVALID_EMAIL', problem ?? 'Enter a valid email address, like tolu@example.com.');
    }
    return { kind: 'EMAIL', value: email };
  }
  const phone = normalizeNigerianPhone(input.phone ?? '');
  if (!phone) {
    throw new AppError(
      HttpStatus.BAD_REQUEST,
      'INVALID_PHONE',
      'Enter a valid Nigerian mobile number, e.g. 0803 123 4567.',
    );
  }
  return { kind: 'PHONE', value: phone };
}
