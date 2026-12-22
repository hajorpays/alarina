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
  /**
   * A strongly blurred, tiny JPEG (base64) of the newest person waiting on you (ADR 0073): colour
   * and light, never a face, never a name. Null when nobody is waiting.
   */
  teaser?: string | null;
}

export function writeWidget(_snapshot: WidgetSnapshot): void {}

export function writeWidgetWords(_words: { text: string; theme: string }[]): void {}
