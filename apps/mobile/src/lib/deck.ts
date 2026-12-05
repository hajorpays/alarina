import { prefs } from './storage';

/**
 * Discover's small memory on this device:
 * - "Later": people you swiped up on, by id only (no names or photos), kept in the encrypted
 *   store so they come back after the app restarts. Cleared on sign-out.
 * - "Front": people you just took a "Not now" back for, shown first next time (memory only).
 */
const LATER_KEY = 'alarina.discover.later.v1';
let front: string[] = [];

export async function loadLater(): Promise<string[]> {
  try {
    const raw = await prefs.get(LATER_KEY);
    const ids: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string').slice(0, 50) : [];
  } catch {
    return [];
  }
}

export function saveLater(ids: string[]): void {
  void prefs.set(LATER_KEY, JSON.stringify(ids.slice(0, 50))).catch(() => undefined);
}

export function clearLater(): void {
  front = [];
  void prefs.remove(LATER_KEY).catch(() => undefined);
}

export function bringToFront(userId: string): void {
  front = [userId, ...front.filter((x) => x !== userId)];
}

/** Takes the "show first" list (once). */
export function takeFront(): string[] {
  const out = front;
  front = [];
  return out;
}

/** The one-time swipe demo on Discover: shown once per device. */
const HINT_KEY = 'alarina.discover.swipe-hint.v1';

export async function swipeHintSeen(): Promise<boolean> {
  try {
    return (await prefs.get(HINT_KEY)) === '1';
  } catch {
    return true;
  }
}

export function markSwipeHintSeen(): void {
  void prefs.set(HINT_KEY, '1').catch(() => undefined);
}
