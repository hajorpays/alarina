import type { VerificationProvider } from '@prisma/client';

export const IDENTITY_PROVIDER = Symbol('IDENTITY_PROVIDER');

/**
 * Result of a verification, normalised from any provider (ADR 0014). It is used once to decide
 * the outcome and then discarded: only the outcome, flags, a keyed hash of the document number
 * and the provider reference are stored.
 */
export interface NormalisedVerificationResult {
  providerRef: string;
  /** MATCH: the ID record exists and belongs to the person; NO_MATCH: it does not. */
  outcome: 'MATCH' | 'NO_MATCH' | 'INCONCLUSIVE';
  /** YYYY-MM-DD from the identity record, if the provider returned one. Never stored. */
  documentDateOfBirth: string | null;
  /** Document number (e.g. NIN). Hashed with a secret key for duplicate detection, never stored. */
  documentNumber: string | null;
  /** Live selfie matched the identity record. */
  selfieMatched: boolean;
  /** Short provider result code for reviewers (no personal data). */
  resultCode: string;
}

/**
 * Replaceable identity-verification provider (ADR 0008, ADR 0047: Dojah, NIN + selfie). The person
 * enters their NIN and takes the selfie on the provider's hosted page, so MyAlárinà never handles
 * the NIN or images. Results arrive asynchronously and are applied through
 * VerificationService.applyResult — implementations must authenticate their callbacks.
 */
export interface IdentityVerificationProvider {
  readonly name: VerificationProvider;
  /** Opens a session for our `reference`. Throws if the provider is unavailable. */
  startSession(input: {
    reference: string;
    userId: string;
  }): Promise<{ redirectUrl: string | null }>;
  /**
   * Asks the provider for the finished result of `reference` (null while it is still running).
   * Optional: providers that only push results leave it out. `force` skips the provider's own
   * throttling (used after an authenticated webhook).
   */
  fetchResult?(reference: string, force?: boolean): Promise<NormalisedVerificationResult | null>;
}

export class VerificationProviderError extends Error {
  constructor(provider: string) {
    super(`Identity verification could not be started via ${provider}`);
    this.name = 'VerificationProviderError';
  }
}
