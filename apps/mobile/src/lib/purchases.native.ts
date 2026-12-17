import { Platform } from 'react-native';
import type { PlusPlan } from '@alarina/shared';
import type { PurchasesPackage } from 'react-native-purchases';
import type { StorePlan } from './purchases';

export type { StorePlan } from './purchases';

/**
 * App Store and Google Play subscriptions through RevenueCat (ADR 0065 §7). The app logs in to
 * RevenueCat with our own user id, so RevenueCat's webhook can tell our server whose purchase it
 * was; the server alone grants Plus, the app then asks GET /plus. Needs a development or EAS build
 * (native code; not in Expo Go). Without a key for this platform none of this runs.
 */
const KEY = Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY : process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY;

type PurchasesModule = typeof import('react-native-purchases').default;
let sdk: PurchasesModule | null = null;
let configuredFor: string | null = null;

/** Loads and configures the SDK on first use, for this user. Throws if the native module isn't in this build. */
async function ready(userId: string): Promise<PurchasesModule> {
  if (!KEY) throw new Error('Store purchases aren’t set up in this build.');
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded only when a key is set
  sdk ??= (require('react-native-purchases') as { default: PurchasesModule }).default;
  if (configuredFor === null) {
    sdk.configure({ apiKey: KEY, appUserID: userId });
    configuredFor = userId;
  } else if (configuredFor !== userId) {
    await sdk.logIn(userId);
    configuredFor = userId;
  }
  return sdk;
}

const PLAN_OF: Record<string, PlusPlan> = { WEEKLY: 'weekly', MONTHLY: 'monthly', THREE_MONTH: 'quarterly' };

export function storeConfigured(): boolean {
  return !!KEY;
}

/** The current offering's Plus plans with the store's own prices; null if the store has none. */
export async function storePlans(userId: string): Promise<StorePlan[] | null> {
  const p = await ready(userId);
  const offerings = await p.getOfferings();
  const pkgs = offerings.current?.availablePackages ?? [];
  const plans = pkgs
    .map((pkg): StorePlan | null => {
      const plan = PLAN_OF[pkg.packageType];
      return plan ? { plan, price: pkg.product.priceString, ref: pkg } : null;
    })
    .filter((x): x is StorePlan => !!x);
  const order: PlusPlan[] = ['weekly', 'monthly', 'quarterly'];
  return plans.length ? plans.sort((a, b) => order.indexOf(a.plan) - order.indexOf(b.plan)) : null;
}

export async function storeBuy(userId: string, plan: StorePlan): Promise<'done' | 'cancelled'> {
  const p = await ready(userId);
  try {
    await p.purchasePackage(plan.ref as PurchasesPackage);
    return 'done';
  } catch (e) {
    const err = e as { code?: string; userCancelled?: boolean | null };
    if (err.userCancelled || err.code === p.PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) return 'cancelled';
    throw new Error('The store couldn’t finish that. Please try again.');
  }
}

/** Asks the store to resend past purchases; RevenueCat then tells our server. */
export async function storeRestore(userId: string): Promise<void> {
  const p = await ready(userId);
  await p.restorePurchases();
}
