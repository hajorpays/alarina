/**
 * MyAlárinà Plus (ADR 0065): free to belong, Plus to be seen by the right people sooner.
 * The server alone decides who has Plus; the app only asks.
 */

import type { PersonCard } from './circles';

export const PLUS_PLANS = ['weekly', 'monthly', 'quarterly'] as const;
export type PlusPlan = (typeof PLUS_PLANS)[number];

export const PLUS_PLAN_LABELS: Record<PlusPlan, string> = {
  weekly: '1 week',
  monthly: '1 month',
  quarterly: '3 months',
};

/** Every Plus feature, used to say why the Plus sheet opened. */
export const PLUS_FEATURES = [
  'LIKES',
  'BEST_FIT',
  'PRIVATE_MODE',
  'TRUST_FILTERS',
  'TRAVEL',
  'MORE_INTERESTED',
  'UNDO',
  'SECOND_LOOK',
  'PASSES',
  'WEEK_NUMBERS',
] as const;
export type PlusFeature = (typeof PLUS_FEATURES)[number];

/** Where someone's Plus comes from, when they have it. */
export type PlusSourceView = 'TRIAL' | 'FOUNDING' | 'APP_STORE' | 'PLAY_STORE' | 'PAYSTACK' | 'STAFF' | 'REFERRAL' | 'MOCK' | 'EVERYONE';

export interface PlusPrice {
  plan: PlusPlan;
  /** Kobo. */
  amount: number;
}

export interface PlusStatus {
  /** True while they have Plus (or the paywall is off and Plus is for everyone). */
  plus: boolean;
  /** Is anyone asked to pay at all? When false the app shows no Plus offers. */
  paywall: boolean;
  source: PlusSourceView | null;
  /** When the current Plus ends; null for "everyone" or no Plus. */
  endsAt: string | null;
  /** Won't renew (cancelled in the store or a one-off web purchase). */
  renews: boolean;
  /** The one-time trial hasn't been used yet. */
  trialAvailable: boolean;
  /** Interested a day for this person right now. */
  interestsPerDay: number;
  /** Web prices (the stores show their own). */
  prices: PlusPrice[];
  /** Days of Plus a friend you bring and you each get (ADR 0066); 0 when referrals are off. */
  referralDays: number;
}

/** POST /plus/checkout (web). */
export interface PlusCheckoutRequest {
  plan: PlusPlan;
}
export interface PlusCheckoutResponse {
  /** Open this to pay (Paystack). Null when the mock granted Plus straight away (development). */
  url: string | null;
  reference: string;
}

/** A Plus member's own settings (ADR 0065 §2.3–2.5). */
export interface PlusSettingsView {
  privateMode: boolean;
  onlyVerifiedId: boolean;
  onlyRecommendedTwice: boolean;
  onlyVouchedInMyCircles: boolean;
  travel: {
    state: string;
    city: string | null;
    fromAbroad: boolean;
    until: string;
  } | null;
}

export type PlusSettingsUpdate = Partial<Omit<PlusSettingsView, 'travel'>> & {
  /** Null ends Travel Mode. `days` 1–30. */
  travel?: { state: string; city?: string | null; fromAbroad?: boolean; days: number } | null;
};

/** Today's Best Fit (ADR 0065 §2.2). Free members get the reasons and a blurred photo. */
export interface DailyBestFitView {
  /** Plus members: the person. Always null for free members (no name or id), and when nobody fits today. */
  card: PersonCard | null;
  /** Someone fits today. Free members then get the reasons and GET /plus/best-fit/teaser (blurred). */
  available: boolean;
  reasons: string[];
  /** False for free members: the app blurs the photo and hides the name. */
  unlocked: boolean;
  /** The Lagos day it was picked for (YYYY-MM-DD). */
  day: string;
}

/** Likes received (ADR 0065 §1, §2.1). */
export interface LikesSummary {
  /** How many people are waiting on your answer. */
  count: number;
  /** Plus only: the full list. Free members meet them one at a time in Discover. */
  unlocked: boolean;
}

/** Your week in numbers (ADR 0065 §2.8). Counts only; under 5 reads as "a few" (null). */
export interface WeekNumbers {
  views: number | null;
  interested: number | null;
  /** "photo:<position>" or "prompt:<key>": what got the most likes this week, if anything did. */
  topLiked: string | null;
  from: string;
  to: string;
}

/** Bring a friend, both get extra Interested (ADR 0071). GET /invite. */
export interface InviteView {
  /** Extra Interested each side gets when a friend joins with your link and adds a photo; 0 when off. */
  bonus: number;
  /** Extra Interested you have banked, used after the day's own run out. */
  bonusLeft: number;
  /** Friends who earned you a bonus in the last 7 days, and the most that count. */
  friendsThisWeek: number;
  friendsPerWeek: number;
}
