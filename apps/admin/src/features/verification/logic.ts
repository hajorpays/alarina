import {
  REVIEW_DECISION_REASONS,
  type ReviewDecision,
  type ReviewDecisionReason,
  type ReviewReason,
  type VerificationCase,
} from '@alarina/shared';

export const DAY_MS = 24 * 60 * 60 * 1000;

/** The API returns at most this many cases per scope (verification.service `take`). */
export const QUEUE_PAGE_LIMIT = 100;

/**
 * When a case started waiting for a person: the provider result (completedAt) put it in review;
 * before a result arrives only startedAt exists.
 */
export function waitingSince(c: Pick<VerificationCase, 'startedAt' | 'completedAt'>): number {
  return new Date(c.completedAt ?? c.startedAt).getTime();
}

/** Oldest first, by when the case started waiting; ties broken by id so the order is stable. */
export function oldestFirst<T extends Pick<VerificationCase, 'id' | 'startedAt' | 'completedAt'>>(cases: readonly T[]): T[] {
  return [...cases].sort((a, b) => waitingSince(a) - waitingSince(b) || a.id.localeCompare(b.id));
}

/** Share (0–1) of the queue that has waited longer than a day; null for an empty queue. */
export function shareOlderThanDay(cases: readonly Pick<VerificationCase, 'startedAt' | 'completedAt'>[], now: number): number | null {
  if (!cases.length) return null;
  return cases.filter((c) => now - waitingSince(c) > DAY_MS).length / cases.length;
}

/** The longest wait in ms, or null for an empty queue. */
export function oldestWaitMs(cases: readonly Pick<VerificationCase, 'startedAt' | 'completedAt'>[], now: number): number | null {
  if (!cases.length) return null;
  return Math.max(0, now - Math.min(...cases.map(waitingSince)));
}

/** "3d 4h", "5h 12m", "8m" — a compact wait. */
export function formatWait(ms: number | null): string {
  if (ms == null) return '—';
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return `${Math.max(0, mins)}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ${mins % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

const LAGOS_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit' });

/** Calendar day in Lagos, "2026-12-12". */
export function lagosDay(t: number | string | Date): string {
  return LAGOS_DAY.format(new Date(t));
}

/** Decided cases whose review happened today (Lagos calendar day). */
export function decidedToday(cases: readonly Pick<VerificationCase, 'reviewedAt'>[], now: number): number {
  const today = lagosDay(now);
  return cases.filter((c) => c.reviewedAt && lagosDay(c.reviewedAt) === today).length;
}

/** Count of open cases per review reason, in a fixed order, skipping empty buckets. */
export function countByReason(cases: readonly Pick<VerificationCase, 'reason'>[]): { reason: ReviewReason | null; count: number }[] {
  const order: (ReviewReason | null)[] = ['DOB_MISMATCH', 'PROVIDER_INCONCLUSIVE', 'DUPLICATE_IDENTITY', 'UNDER_18_ON_DOCUMENT', null];
  return order.map((reason) => ({ reason, count: cases.filter((c) => c.reason === reason).length })).filter((b) => b.count > 0);
}

/** Decision reasons the DTO accepts, split by the decision each one records. */
export function reasonsFor(decision: ReviewDecision): ReviewDecisionReason[] {
  return (Object.keys(REVIEW_DECISION_REASONS) as ReviewDecisionReason[]).filter((k) => REVIEW_DECISION_REASONS[k].decision === decision);
}

export function decisionOf(reason: ReviewDecisionReason): ReviewDecision {
  return REVIEW_DECISION_REASONS[reason].decision;
}

/** The reason most likely to fit, given why the case is in review (pre-selected by A / F). */
export function suggestedReason(reviewReason: ReviewReason | null, decision: ReviewDecision): ReviewDecisionReason {
  const table: Record<ReviewReason | 'NONE', Record<ReviewDecision, ReviewDecisionReason>> = {
    DOB_MISMATCH: { APPROVED: 'MINOR_DISCREPANCY', REJECTED: 'MISMATCH_CONFIRMED' },
    PROVIDER_INCONCLUSIVE: { APPROVED: 'DOCUMENT_CONFIRMED', REJECTED: 'INSUFFICIENT_EVIDENCE' },
    DUPLICATE_IDENTITY: { APPROVED: 'PREVIOUS_ACCOUNT_CLOSED', REJECTED: 'DUPLICATE_CONFIRMED' },
    UNDER_18_ON_DOCUMENT: { APPROVED: 'DOCUMENT_CONFIRMED', REJECTED: 'UNDER_18' },
    NONE: { APPROVED: 'DOCUMENT_CONFIRMED', REJECTED: 'INSUFFICIENT_EVIDENCE' },
  };
  return table[reviewReason ?? 'NONE'][decision];
}

/**
 * Which case to show after `currentId` leaves the queue: the one after it in the old order, else
 * the one before it, else none. `visible` is the queue as currently shown (current still in it).
 */
export function nextAfter<T extends { id: string }>(visible: readonly T[], currentId: string): T | null {
  const i = visible.findIndex((c) => c.id === currentId);
  if (i === -1) return visible[0] ?? null;
  return visible[i + 1] ?? visible[i - 1] ?? null;
}

/** J/K movement within the queue, clamped at the ends. */
export function step<T extends { id: string }>(visible: readonly T[], currentId: string | null, delta: 1 | -1): T | null {
  if (!visible.length) return null;
  const i = currentId ? visible.findIndex((c) => c.id === currentId) : -1;
  if (i === -1) return visible[0] ?? null;
  return visible[Math.max(0, Math.min(visible.length - 1, i + delta))] ?? null;
}

export type ShortcutAction = 'approve' | 'fail' | 'next' | 'prev' | 'submit';

/** Keyboard shortcuts in the case panel; ignores typing in fields and modified keys. */
export function shortcutFor(e: { key: string; metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean; target?: EventTarget | null }): ShortcutAction | null {
  if (e.metaKey || e.ctrlKey || e.altKey) return null;
  const t = e.target as { tagName?: string; isContentEditable?: boolean } | null;
  if (t && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return null;
  switch (e.key.toLowerCase()) {
    case 'a':
      return 'approve';
    case 'f':
      return 'fail';
    case 'j':
      return 'next';
    case 'k':
      return 'prev';
    case 'enter':
      // Enter on a focused button or link already activates it.
      return t && (t.tagName === 'BUTTON' || t.tagName === 'A') ? null : 'submit';
    default:
      return null;
  }
}
