import {
  ADMIN_RESTORE_REASONS,
  REPORT_CATEGORIES,
  SAFETY_REASON_KEYS,
  type ReportCategory,
  type SafetyAction,
  type SafetyReasonCode,
} from '@alarina/shared';
import { ApiError } from '@/lib/api';

/** The API returns at most this many items per safety queue (reports, flags, appeals). */
export const QUEUE_CAP = 100;
/** ResolveCaseDto.note: @MaxLength(1000). */
export const NOTE_MAX = 1000;

const HOUR = 3_600_000;

export type Urgency = 'fresh' | 'aging' | 'overdue';

/** Under a day is fresh, under three days is aging, anything older is overdue. */
export function urgency(createdAt: string, now: number): Urgency {
  const h = (now - new Date(createdAt).getTime()) / HOUR;
  if (h < 24) return 'fresh';
  if (h < 72) return 'aging';
  return 'overdue';
}

/** A compact wait: "4 min", "5 h", "3 d". */
export function waitLabel(createdAt: string, now: number): string {
  const ms = Math.max(0, now - new Date(createdAt).getTime());
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `${Math.max(1, min)} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h`;
  return `${Math.floor(h / 24)} d`;
}

/** A sorted copy, oldest first. */
export function oldestFirst<T extends { createdAt: string }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}

/** The earliest `createdAt` across several queues, or null when they are all empty / not loaded. */
export function oldestWaiting(lists: readonly (readonly { createdAt: string }[] | undefined)[]): string | null {
  let best: number | null = null;
  let iso: string | null = null;
  for (const list of lists) {
    for (const item of list ?? []) {
      const t = new Date(item.createdAt).getTime();
      if (best === null || t < best) {
        best = t;
        iso = item.createdAt;
      }
    }
  }
  return iso;
}

/** Share (0–1) of waiting items that arrived within `hours`; null for an empty queue (not zero). */
export function shareWaitingUnder(items: readonly { createdAt: string }[], now: number, hours = 24): number | null {
  if (!items.length) return null;
  const fresh = items.filter((i) => now - new Date(i.createdAt).getTime() < hours * HOUR).length;
  return fresh / items.length;
}

/** Reports per category, busiest first, only categories that appear. */
export function categoryCounts(items: readonly { category: ReportCategory }[]): { key: ReportCategory; label: string; count: number }[] {
  const m = new Map<ReportCategory, number>();
  for (const i of items) m.set(i.category, (m.get(i.category) ?? 0) + 1);
  return [...m.entries()]
    .map(([key, count]) => ({ key, label: REPORT_CATEGORIES[key] ?? key, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/** "100+" once the API's cap is reached, since there may be more waiting. */
export function countLabel(n: number, cap = QUEUE_CAP): string {
  return n >= cap ? `${cap}+` : String(n);
}

/** Restriction and suspension take effect at once, so they ask first. */
export function isRestrictive(action: SafetyAction): boolean {
  return action !== 'NO_ACTION';
}

/** Reason codes offered when deciding a case (APPEAL_UPHELD belongs to reinstatement). */
export function reasonsForDecision(action: SafetyAction): SafetyReasonCode[] {
  const all = SAFETY_REASON_KEYS.filter((k) => k !== 'APPEAL_UPHELD');
  if (action === 'NO_ACTION') return all.filter((k) => k === 'NOT_A_VIOLATION' || k === 'INSUFFICIENT_EVIDENCE');
  return all.filter((k) => k !== 'NOT_A_VIOLATION' && k !== 'INSUFFICIENT_EVIDENCE');
}

/** Reason codes for lifting a restriction or suspension (shared with the Members section). */
export const REINSTATE_REASONS: readonly SafetyReasonCode[] = ADMIN_RESTORE_REASONS;

const CATEGORY_REASON: Partial<Record<ReportCategory, SafetyReasonCode>> = {
  HARASSMENT: 'HARASSMENT',
  INAPPROPRIATE_CONTENT: 'SEXUAL_CONTENT',
  SCAM_OR_FRAUD: 'FRAUD',
  FAKE_PROFILE: 'IMPERSONATION',
  UNDERAGE: 'UNDERAGE',
  SAFETY_CONCERN: 'THREAT_TO_SAFETY',
};

/** A starting reason for the chosen outcome; the reviewer can always change it. Null = pick one. */
export function suggestedReason(action: SafetyAction, category: ReportCategory): SafetyReasonCode | null {
  if (action === 'NO_ACTION') return 'NOT_A_VIOLATION';
  return CATEGORY_REASON[category] ?? null;
}

/** Plain words for a failed staff action. A step-up refusal asks for a fresh sign-in. */
export function actionErrorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === 'REAUTH_REQUIRED') return 'For your security, sign out and sign in again, then try once more.';
    return e.message;
  }
  return e instanceof Error ? e.message : 'Something went wrong. Please try again.';
}

export function isReauth(e: unknown): boolean {
  return e instanceof ApiError && e.code === 'REAUTH_REQUIRED';
}
