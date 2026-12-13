import { ADMIN_ROLES, isAdminRole, type AdminRole, type Role } from '@alarina/shared';

export const ROUND_MIN = 0.4;
export const ROUND_MAX = 1.4;
export const ROUND_STEP = 0.05;

/** A friendly name for the corner roundness multiplier. */
export function roundLabel(r: number): string {
  if (r < 0.7) return 'Crisp';
  if (r < 0.95) return 'Soft';
  if (r <= 1.05) return 'Standard';
  if (r < 1.25) return 'Rounded';
  return 'Pebble';
}

/** Clamp and snap a slider value to the allowed roundness range. */
export function clampRound(r: number): number {
  if (!Number.isFinite(r)) return 1;
  const snapped = Math.round(r / ROUND_STEP) * ROUND_STEP;
  return Math.min(ROUND_MAX, Math.max(ROUND_MIN, Number(snapped.toFixed(2))));
}

/** Staff roles only, in the order of least-privilege seniority (member roles aren't shown here). */
export function staffRoles(roles: readonly Role[]): AdminRole[] {
  return ADMIN_ROLES.filter((r) => roles.includes(r) && isAdminRole(r));
}

export type ThemeChoice = 'light' | 'dark' | 'system';

/** next-themes may report undefined (before mount) or a custom value; fall back to system. */
export function themeChoice(theme: string | undefined): ThemeChoice {
  return theme === 'light' || theme === 'dark' ? theme : 'system';
}
