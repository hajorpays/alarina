import type { Role } from '@alarina/shared';
import { formatDistanceToNowStrict, format as fmt } from 'date-fns';

const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: 'Super admin',
  OPERATIONS_ADMIN: 'Operations',
  VERIFICATION_REVIEWER: 'Verification',
  SAFETY_REVIEWER: 'Safety',
  SUPPORT_AGENT: 'Support',
  ANALYST: 'Analyst',
} as Record<Role, string>;

export function roleLabel(r: Role): string {
  return ROLE_LABELS[r] ?? r;
}

/** "3 min ago". */
export function ago(iso: string | Date | null | undefined): string {
  if (!iso) return '—';
  return formatDistanceToNowStrict(new Date(iso), { addSuffix: true });
}

/** "12 Dec 2026". */
export function day(iso: string | Date | null | undefined): string {
  if (!iso) return '—';
  return fmt(new Date(iso), 'd MMM yyyy');
}

/** "12 Dec, 14:05". */
export function dayTime(iso: string | Date | null | undefined): string {
  if (!iso) return '—';
  return fmt(new Date(iso), 'd MMM, HH:mm');
}

/** Short id for display ("a1b2c3d4"). */
export function shortId(id: string): string {
  return id.replace(/-/g, '').slice(0, 8);
}

/** Greeting by Lagos time. */
export function greeting(now = new Date()): string {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Africa/Lagos' }).format(now));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
