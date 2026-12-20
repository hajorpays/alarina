import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import type { PlusFeature, PlusStatus } from '@alarina/shared';
import { api, ApiError } from './api';
import { storeConfigured } from './purchases';
import { prefs } from './storage';

/**
 * MyAlárinà Plus on the device (ADR 0065). The server decides; this only remembers the last
 * answer so screens don't flicker, and refreshes it when asked (after a purchase, on focus).
 */
let cached: PlusStatus | null = null;
const listeners = new Set<(s: PlusStatus) => void>();
let inflight: Promise<PlusStatus> | null = null;

export async function refreshPlus(): Promise<PlusStatus> {
  inflight ??= api<PlusStatus>('/plus')
    .then(phoneView)
    .then((s) => {
      cached = s;
      for (const l of listeners) l(s);
      return s;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/**
 * A phone build without App Store / Google Play purchases set up offers no Plus at all, even when
 * the server asks people to pay: the stores allow only their own billing in the app, and Apple
 * rejects offers that can't be bought (guideline 2.1). Plus someone already has still works.
 */
function phoneView(s: PlusStatus): PlusStatus {
  if (Platform.OS === 'web' || storeConfigured() || !s.paywall) return s;
  return { ...s, paywall: false, trialAvailable: false, referralDays: 0 };
}

/** The current Plus status; fetched once per app session, refreshed by `refreshPlus()`. */
export function usePlus(): PlusStatus | null {
  const [s, setS] = useState(cached);
  useEffect(() => {
    listeners.add(setS);
    if (!cached) void refreshPlus().catch(() => undefined);
    return () => {
      listeners.delete(setS);
    };
  }, []);
  return s;
}

/** The server said this needs Plus (error code PLUS_REQUIRED). */
export function isPlusRequired(e: unknown): boolean {
  return e instanceof ApiError && e.code === 'PLUS_REQUIRED';
}

const OFFER_KEY = 'alarina.plus.offeredOn';

/**
 * Upgrade prompts that appear on their own (not ones the person tapped) show at most once a day
 * (ADR 0065 §5). Returns true and records today when one may show now.
 */
export async function mayOfferPlusToday(): Promise<boolean> {
  const today = new Date().toISOString().slice(0, 10);
  if ((await prefs.get(OFFER_KEY).catch(() => null)) === today) return false;
  await prefs.set(OFFER_KEY, today).catch(() => undefined);
  return true;
}

export type { PlusFeature };
