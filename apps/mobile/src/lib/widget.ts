/** The home-screen widget is iOS only (widget.ios.ts). Elsewhere these do nothing. */
export interface WidgetSnapshot {
  signedIn: boolean;
  fresh: number;
  unread: number;
  open: boolean;
  /** People waiting on your answer (counts only, ADR 0065 §1). */
  waiting?: number;
  /** Newcomers (first 3 days) among the people in your Discover. */
  newInCircles?: number;
  /** Interested left today. */
  interestsLeft?: number;
  /** Days in a row you opened the word for the day (kept on this phone). */
  streak?: number;
  /** When your soonest visitor pass ends (ISO), for a live countdown; null without one. */
  passEndsAt?: string | null;
}

export function writeWidget(_snapshot: WidgetSnapshot): void {}

export function writeWidgetWords(_texts: string[]): void {}
