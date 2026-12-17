import type { PlusPlan } from '@alarina/shared';

/**
 * Store purchases of MyAlárinà Plus (ADR 0065 §7). Apple and Google, through RevenueCat, live in
 * purchases.native.ts. On the web Plus is bought with Paystack instead, so these do nothing here.
 */
export interface StorePlan {
  plan: PlusPlan;
  /** The store's own price text, in the buyer's currency. */
  price: string;
  /** The store package (opaque to screens). */
  ref: unknown;
}

/** A RevenueCat key is set for this platform. */
export function storeConfigured(): boolean {
  return false;
}

export function storePlans(_userId: string): Promise<StorePlan[] | null> {
  return Promise.resolve(null);
}

/** 'done' once the store took the payment; 'cancelled' when they backed out. */
export function storeBuy(_userId: string, _p: StorePlan): Promise<'done' | 'cancelled'> {
  return Promise.resolve('cancelled');
}

export function storeRestore(_userId: string): Promise<void> {
  return Promise.resolve();
}
