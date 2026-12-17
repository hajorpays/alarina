import type { PlusPlan } from '@alarina/shared';

/**
 * Web purchases of MyAlárinà Plus (ADR 0065 §7) behind a replaceable provider (CLAUDE.md §7).
 * A purchase is a one-off period that never renews by itself, so there is no card on file and
 * nothing to cancel. Whatever a provider says, the server grants Plus only after `verify` has
 * fetched the payment back with our own secret key.
 */
export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

export interface CheckoutStart {
  /** Our random reference; the idempotency key of the entitlement. */
  reference: string;
  /** The member's own email: the provider's receipt goes there. */
  email: string;
  amountKobo: number;
  /** Where the provider sends the browser back to after paying. */
  callbackUrl: string;
  userId: string;
  plan: PlusPlan;
}

/** A payment as the provider reports it to us, fetched with our secret key. */
export interface VerifiedPayment {
  reference: string;
  /** The provider says the money arrived. */
  paid: boolean;
  /** What was charged for the product, in kobo (before any fee the payer covered). */
  amountKobo: number;
  currency: string;
  /** From the metadata we attached at checkout; null if it's missing or not ours. */
  userId: string | null;
  plan: string | null;
}

export interface PaymentProvider {
  readonly name: 'mock' | 'paystack';
  /** Starts a checkout. Returns the page to pay on, or null when nothing needs paying (mock). */
  initialize(start: CheckoutStart): Promise<{ url: string | null }>;
  /** Looks the payment up with our secret key. Null when the provider doesn't know the reference. */
  verify(reference: string): Promise<VerifiedPayment | null>;
}

/** References we make: "plus_" and 24 hex characters. Anything else is refused before any lookup. */
export const REFERENCE_PATTERN = /^plus_[0-9a-f]{24}$/;
