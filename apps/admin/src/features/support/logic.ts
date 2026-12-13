import {
  normalizeEmail,
  normalizeNigerianPhone,
  type HelpAdminSummary,
  type HelpStatus,
  type PrivacyRequestAdminView,
} from '@alarina/shared';
import { ApiError } from '@/lib/api';

export const HOUR_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * HOUR_MS;

/**
 * Internal response target for correction and objection requests, counted from when the member
 * asked. The API returns only `createdAt`; it stores no due date. 30 days is the team's working
 * target for NDPA data-subject requests, not a value the API enforces.
 */
export const RESPONSE_TARGET_DAYS = 30;
/** Within this many days of the target a request turns coral. */
export const DUE_SOON_DAYS = 7;

export type DeadlineTone = 'ok' | 'soon' | 'over';

export interface Deadline {
  due: Date;
  /** Whole days left (negative once past). */
  daysLeft: number;
  tone: DeadlineTone;
}

export function deadlineOf(createdAt: string, now: number): Deadline {
  const due = new Date(new Date(createdAt).getTime() + RESPONSE_TARGET_DAYS * DAY_MS);
  const left = due.getTime() - now;
  const daysLeft = left >= 0 ? Math.ceil(left / DAY_MS) : -Math.ceil(-left / DAY_MS);
  const tone: DeadlineTone = left < 0 ? 'over' : daysLeft <= DUE_SOON_DAYS ? 'soon' : 'ok';
  return { due, daysLeft, tone };
}

/** "12 days left", "Due today", "3 days over". */
export function deadlineLabel(d: Deadline): string {
  if (d.daysLeft === 0) return 'Due today';
  if (d.daysLeft > 0) return `${d.daysLeft} day${d.daysLeft === 1 ? '' : 's'} left`;
  const over = -d.daysLeft;
  return `${over} day${over === 1 ? '' : 's'} over`;
}

/** Only open requests (received or being handled) have a deadline to meet. */
export function isOpenRequest(r: Pick<PrivacyRequestAdminView, 'status'>): boolean {
  return r.status === 'RECEIVED' || r.status === 'IN_PROGRESS';
}

/** The open request whose target is soonest, or null. */
export function soonestDue<T extends Pick<PrivacyRequestAdminView, 'status' | 'createdAt'>>(items: readonly T[] | undefined, now: number): Deadline | null {
  const open = (items ?? []).filter(isOpenRequest);
  if (!open.length) return null;
  const oldest = open.reduce((a, b) => (new Date(a.createdAt) <= new Date(b.createdAt) ? a : b));
  return deadlineOf(oldest.createdAt, now);
}

/** Staff-facing status wording (the member-facing labels live in HELP_STATUS_LABELS). */
export const HELP_STATUS_CHIP: Record<HelpStatus, { label: string; tone: 'warn' | 'ok' | 'neutral' }> = {
  OPEN: { label: 'Needs a reply', tone: 'warn' },
  ANSWERED: { label: 'Replied', tone: 'ok' },
  CLOSED: { label: 'Closed', tone: 'neutral' },
};

/** How urgent a help thread waiting on the team looks: a day turns sand, three days coral. */
export function waitTone(status: HelpStatus, lastMessageAt: string, now: number): 'neutral' | 'warn' | 'bad' {
  if (status !== 'OPEN') return 'neutral';
  const waited = now - new Date(lastMessageAt).getTime();
  if (waited > 3 * DAY_MS) return 'bad';
  if (waited > DAY_MS) return 'warn';
  return 'neutral';
}

/**
 * A thread is unread when it is waiting on the team and this browser has not opened it since its
 * last message. `seen` maps thread id → the `lastMessageAt` that was on screen when opened.
 */
export function isUnread(t: Pick<HelpAdminSummary, 'id' | 'status' | 'lastMessageAt'>, seen: Readonly<Record<string, string>>): boolean {
  return t.status === 'OPEN' && seen[t.id] !== t.lastMessageAt;
}

/** Characters left in a reply; negative when over. */
export function remaining(text: string, max: number): number {
  return max - text.length;
}

/** A reply the API will accept (HelpReplyDto: 1..max characters, not just spaces). */
export function canSend(text: string, max: number): boolean {
  return text.trim().length > 0 && text.length <= max;
}

/** The member's contact for support sign-out: a Nigerian mobile number or an email address. */
export function validContact(input: string): boolean {
  const v = input.trim();
  return !!v && (normalizeNigerianPhone(v) !== null || normalizeEmail(v) !== null);
}

export const REAUTH_MESSAGE = 'This needs a recent sign-in. Sign out, sign in again, then try once more.';

/** A short, honest message for a failed staff action. */
export function staffMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'REAUTH_REQUIRED') return REAUTH_MESSAGE;
    return err.message;
  }
  return err instanceof Error ? err.message : 'Something went wrong. Please try again.';
}

export function isReauth(err: unknown): boolean {
  return err instanceof ApiError && err.code === 'REAUTH_REQUIRED';
}
