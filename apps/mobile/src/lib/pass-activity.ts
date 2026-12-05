import type { DiscoverPass } from '@alarina/shared';
import { nativeEndAll, nativeShowPass } from './live-activity';

/**
 * The pass countdown in the Dynamic Island and on the lock screen (iOS), like a ride's ETA.
 * Shown for a pass (or visitor pass) in its final hours, the soonest to end first; it counts down
 * by itself and goes when the pass ends. Discreet: a time and a count only, never a name, photo
 * or circle name (CLAUDE.md §6.12). iOS's own Live Activities switch turns it off.
 */
const FINAL_HOURS_MS = 8 * 60 * 60 * 1000; // iOS keeps a Live Activity for up to 8 hours

export function syncPassActivity(passes: DiscoverPass[], now = Date.now()): void {
  const ending = passes
    .filter((p) => p.kind !== 'MEMBER' && p.expiresAt)
    .map((p) => ({ p, ends: new Date(p.expiresAt!).getTime() }))
    .filter(({ ends }) => ends > now && ends - now <= FINAL_HOURS_MS)
    .sort((a, b) => a.ends - b.ends)[0];
  const run = ending ? nativeShowPass(ending.p.circleId, ending.ends, ending.p.left) : nativeEndAll();
  void run.catch(() => undefined);
}

/** On sign-out. */
export function endPassActivity(): void {
  void nativeEndAll().catch(() => undefined);
}
