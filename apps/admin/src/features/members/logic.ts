import {
  ADMIN_ACCOUNT_STATUSES,
  ADMIN_ID_PREFIX_MIN,
  ADMIN_ROLES,
  SAFETY_REASON_CODES,
  isAdminRole,
  type AdminAccountStatus,
  type AdminMatchmakingStatus,
  type AdminMemberDetail,
  type AdminRole,
  type AdminSafetyEvent,
  type AdminSignInMethod,
  type Role,
  type SafetyReasonCode,
  type VerificationStatus,
} from '@alarina/shared';
import { roleLabel } from '@/lib/format';

export type Tone = 'ok' | 'warn' | 'bad' | 'accent' | 'neutral';

// ─── Lookup query ───────────────────────────────────────────────────────────

/** A whole email address: something@domain.tld, no spaces. The API normalises and hashes it. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ID_CHARS = /^[0-9a-f-]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type QueryCheck =
  | { ok: true; kind: 'email' | 'id' | 'name'; q: string }
  | { ok: false; message: string | null };

/**
 * Checks a lookup before it reaches the API (which checks again): a whole email address, or at
 * least the first 8 hex characters of an account id. Never a name, never part of an email.
 * An empty box returns `message: null` (nothing to say yet).
 */
export function checkQuery(raw: string, open = false): QueryCheck {
  const text = raw.trim();
  if (!text) return { ok: false, message: null };
  // Super admins (`open`) may also search by any part of a name (ADR 0062 amendment 2).
  if (open && !text.includes('@')) {
    const hex = ID_CHARS.test(text.toLowerCase()) ? text.replace(/-/g, '').length : 0;
    if (hex >= ADMIN_ID_PREFIX_MIN) return { ok: true, kind: 'id', q: text.toLowerCase() };
    return text.length >= 2 ? { ok: true, kind: 'name', q: text } : { ok: false, message: 'Type at least 2 letters.' };
  }
  if (text.includes('@')) {
    return EMAIL.test(text)
      ? { ok: true, kind: 'email', q: text }
      : { ok: false, message: 'Enter the whole email address, e.g. name@example.com.' };
  }
  const id = text.toLowerCase();
  if (!ID_CHARS.test(id)) {
    return { ok: false, message: 'Names can’t be searched. Use a full email or a member ID.' };
  }
  const hex = id.replace(/-/g, '').length;
  if (hex < ADMIN_ID_PREFIX_MIN) {
    return { ok: false, message: `Add ${ADMIN_ID_PREFIX_MIN - hex} more ID character${ADMIN_ID_PREFIX_MIN - hex === 1 ? '' : 's'}.` };
  }
  return { ok: true, kind: 'id', q: id };
}

export function isUuid(v: string | null | undefined): v is string {
  return !!v && UUID.test(v.toLowerCase());
}

export interface LookupFilters {
  status: AdminAccountStatus | null;
  role: Role | null;
}

/**
 * The search path, or null when the API would refuse it. With no query, only a staff role
 * filter lists anyone (staff, never members).
 */
export function searchPath(q: string, f: LookupFilters, open = false): string | null {
  const check = checkQuery(q, open);
  const staffList = !q.trim() && ((f.role !== null && isAdminRole(f.role)) || (open && (f.role !== null || f.status !== null)));
  if (!check.ok && !staffList) return null;
  const p = new URLSearchParams();
  if (check.ok) p.set('q', check.q);
  if (f.status) p.set('status', f.status);
  if (f.role) p.set('role', f.role);
  p.set('limit', '25');
  return `/admin/users?${p.toString()}`;
}

/** Reads a filter from the URL, ignoring anything the API wouldn't accept. */
export function parseStatus(v: string | null): AdminAccountStatus | null {
  return v && (ADMIN_ACCOUNT_STATUSES as readonly string[]).includes(v) ? (v as AdminAccountStatus) : null;
}

export function parseStaffRole(v: string | null): AdminRole | null {
  return v && (ADMIN_ROLES as readonly string[]).includes(v) ? (v as AdminRole) : null;
}

// ─── Labels ─────────────────────────────────────────────────────────────────

export const ACCOUNT_STATUS: Record<AdminAccountStatus, { label: string; tone: Tone }> = {
  ACTIVE: { label: 'Active', tone: 'ok' },
  SUSPENDED: { label: 'Suspended', tone: 'bad' },
  PENDING_DELETION: { label: 'Deleting', tone: 'warn' },
  DELETED: { label: 'Deleted', tone: 'neutral' },
  GUEST: { label: 'Guest matchmaker', tone: 'accent' },
  HOSTED: { label: 'Set up by a friend', tone: 'accent' },
};

export const MATCHMAKING_STATUS: Record<AdminMatchmakingStatus, { label: string; tone: Tone }> = {
  PARTICIPATING: { label: 'Matchmaking', tone: 'ok' },
  SETTING_UP: { label: 'Setting up', tone: 'warn' },
  WITHDRAWN: { label: 'Stepped back', tone: 'neutral' },
  RECOMMENDER_ONLY: { label: 'Recommender only', tone: 'accent' },
  NOT_STARTED: { label: 'Not started', tone: 'neutral' },
};

export const VERIFICATION: Record<VerificationStatus, { label: string; tone: Tone; progress: number }> = {
  NOT_STARTED: { label: 'Not started', tone: 'neutral', progress: 0 },
  PENDING: { label: 'In progress', tone: 'warn', progress: 0.5 },
  REQUIRES_REVIEW: { label: 'Needs review', tone: 'warn', progress: 0.75 },
  VERIFIED: { label: 'ID verified', tone: 'ok', progress: 1 },
  FAILED: { label: 'Didn’t pass', tone: 'bad', progress: 0.25 },
  EXPIRED: { label: 'Expired', tone: 'neutral', progress: 0.25 },
};

export const SIGN_IN: Record<AdminSignInMethod, string> = {
  EMAIL: 'Email code',
  PHONE: 'Phone',
  GOOGLE: 'Google',
  APPLE: 'Apple',
};

const MEMBER_ROLE_LABEL: Record<string, string> = { PARTICIPANT: 'Single' };

/** Role chips: staff roles first (they change what an action may do), then member roles. */
export function roleChips(roles: readonly Role[]): { role: Role; label: string; staff: boolean }[] {
  // Every account is a matchmaker, so that says nothing about this one.
  return roles
    .filter((role) => role !== 'MATCHMAKER')
    .map((role) => ({ role, staff: isAdminRole(role), label: isAdminRole(role) ? roleLabel(role) : (MEMBER_ROLE_LABEL[role] ?? role) }))
    .sort((a, b) => Number(b.staff) - Number(a.staff));
}

const CONSENT_LABEL: Record<string, string> = {
  ACCOUNT_REGISTRATION: 'Account',
  MATCHMAKING_PARTICIPATION: 'Matchmaking',
  PLATFORM_DISCOVERY: 'Being open',
  PREFERENCE_PROCESSING: 'Preferences',
  SENSITIVE_DATA_FAITH: 'Faith',
  SENSITIVE_DATA_GENOTYPE: 'Genotype',
  IDENTITY_VERIFICATION: 'ID check',
  PROFILE_PHOTO_DISCLOSURE: 'Photos',
  RECOMMENDATION_DISCLOSURE: 'Recommendations',
  INTRODUCTION_DISCLOSURE: 'Introductions',
  MESSAGING: 'Messaging',
  MARKETING_COMMUNICATIONS: 'Marketing',
  GUEST_MATCHMAKER: 'Guest matchmaker terms',
};

export function consentLabel(type: string): string {
  return CONSENT_LABEL[type] ?? type.toLowerCase().replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

export const SAFETY_EVENT: Record<AdminSafetyEvent['action'], { label: string; tone: Tone }> = {
  SUSPENDED: { label: 'Suspended', tone: 'bad' },
  REINSTATED: { label: 'Restored', tone: 'ok' },
  MATCHING_RESTRICTED: { label: 'Removed from matching', tone: 'warn' },
  NO_ACTION: { label: 'Reviewed, no action', tone: 'neutral' },
};

export function reasonLabel(code: string): string {
  return SAFETY_REASON_CODES[code as SafetyReasonCode] ?? code;
}

// ─── Actions ────────────────────────────────────────────────────────────────

export type ActionState =
  | { kind: 'suspend' }
  | { kind: 'restore' }
  /** Nothing to offer, with a short reason shown in place of the button. */
  | { kind: 'none'; why: string | null };

/**
 * Which action the dashboard offers for this account. The API decides in the end; this only
 * avoids offering what it would refuse (yourself, a staff account unless super admin, a closed
 * account).
 */
export function actionFor(
  m: Pick<AdminMemberDetail, 'id' | 'status' | 'roles' | 'suspension'>,
  me: { id: string; roles: readonly Role[] },
): ActionState {
  const mayAct = me.roles.some((r) => r === 'SUPER_ADMIN' || r === 'SAFETY_REVIEWER' || r === 'OPERATIONS_ADMIN');
  if (!mayAct) return { kind: 'none', why: null };
  if (m.id === me.id) return { kind: 'none', why: 'This is your own account.' };
  if (m.roles.some(isAdminRole) && !me.roles.includes('SUPER_ADMIN')) {
    return { kind: 'none', why: 'Only a super admin can suspend a staff account.' };
  }
  if (m.suspension.suspended || m.status === 'SUSPENDED') return { kind: 'restore' };
  if (m.status === 'DELETED' || m.status === 'PENDING_DELETION') return { kind: 'none', why: 'This account is closing.' };
  return { kind: 'suspend' };
}

/** "Signed out of 2 devices" / "already signed out everywhere". */
export function sessionsEnded(n: number): string {
  if (n <= 0) return 'They had no active sessions.';
  return `Signed out of ${n} ${n === 1 ? 'device' : 'devices'}.`;
}

/** The detail panel's count tiles; counts the API withholds for this role (null) are left out. */
export function countTiles(c: AdminMemberDetail['counts']): { key: string; label: string; value: number; attention: boolean }[] {
  const all: { key: string; label: string; value: number | null; attention?: boolean }[] = [
    { key: 'friends', label: 'Friends', value: c.friends },
    { key: 'circlesCoordinated', label: 'Circles run', value: c.circlesCoordinated },
    { key: 'circlesJoined', label: 'Circles joined', value: c.circlesJoined },
    { key: 'activeSessions', label: 'Signed-in devices', value: c.activeSessions },
    { key: 'openHelpRequests', label: 'Open help requests', value: c.openHelpRequests, attention: c.openHelpRequests > 0 },
    { key: 'reportsMade', label: 'Reports made', value: c.reportsMade },
    { key: 'reportsAgainst', label: 'Reports about them', value: c.reportsAgainst, attention: (c.reportsAgainst ?? 0) > 0 },
    { key: 'blocksMade', label: 'Blocks made', value: c.blocksMade },
    { key: 'blockedBy', label: 'Blocked by others', value: c.blockedBy, attention: (c.blockedBy ?? 0) > 0 },
  ];
  return all
    .filter((t): t is typeof t & { value: number } => t.value !== null)
    .map((t) => ({ key: t.key, label: t.label, value: t.value, attention: !!t.attention }));
}
