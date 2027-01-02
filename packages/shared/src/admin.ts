// Admin dashboard API (ADR 0062). Staff-only, least privilege, every look at a person audited.
// Nothing here carries messages, chat media, photos, preferences, genotype, faith, private notes,
// recommendation text or who reported whom.
import type { AdminVouch } from './recommenders';

import type { InvitationChannel, InvitationStatus } from './nominations';
import type { VerificationStatus } from './participant';
import type { Role } from './roles';
import type { SafetyReasonCode } from './safety';

/** One page of a cursor-paginated list. Pass `nextCursor` back as `cursor` for the next page. */
export interface AdminPage<T> {
  items: T[];
  nextCursor: string | null;
}

export const ADMIN_PAGE_DEFAULT = 50;
export const ADMIN_PAGE_MAX = 100;

// ─── Members ────────────────────────────────────────────────────────────────

/**
 * Search is exact: a whole email address, or the start of an account id (at least this many
 * characters), never a name, so staff can't browse members.
 */
export const ADMIN_ID_PREFIX_MIN = 8;

export type AdminAccountStatus =
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'PENDING_DELETION'
  | 'DELETED'
  /** A guest matchmaker (ADR 0030): confirmed an email to nominate, never signs in. */
  | 'GUEST'
  /** A profile a friend set up (ADR 0055), not yet signed in to. */
  | 'HOSTED';
export const ADMIN_ACCOUNT_STATUSES: readonly AdminAccountStatus[] = [
  'ACTIVE',
  'SUSPENDED',
  'PENDING_DELETION',
  'DELETED',
  'GUEST',
  'HOSTED',
];

export type AdminMatchmakingStatus =
  /** An active matchmaking profile. */
  | 'PARTICIPATING'
  /** Started setup but hasn't activated. */
  | 'SETTING_UP'
  /** Stepped back from matchmaking. */
  | 'WITHDRAWN'
  /** Not single (ADR 0048): recommends friends only. */
  | 'RECOMMENDER_ONLY'
  | 'NOT_STARTED';

export interface AdminMemberRow {
  id: string;
  /** First name only. */
  firstName: string | null;
  /** e.g. "ad•••@gmail.com". */
  emailMasked: string | null;
  /** The full address: present only for SUPER_ADMIN (the key is absent for other roles). */
  email?: string | null;
  status: AdminAccountStatus;
  createdAt: string;
  roles: Role[];
  verificationStatus: VerificationStatus;
  matchmakingStatus: AdminMatchmakingStatus;
}

/** The super-admin member list returns full search rows (with `email`). */
export type AdminMemberListRow = AdminMemberRow;

/**
 * The profile a SUPER_ADMIN sees on an account (ADR 0062 amendments 2–3). Never chats or chat
 * media, genotype or faith (ADRs 0038/0004: never displayed to anyone), or ID evidence. Photos are
 * fetched one by one from `GET /admin/users/:id/photos/:position`, each view audited.
 */
export interface AdminMemberProfile {
  fullName: string | null;
  email: string | null;
  phone: string | null;
  relationshipStatus: string | null;
  /** Participant profile status (ONBOARDING, ACTIVE, …); null if they never started matchmaking. */
  profileStatus: string | null;
  gender: string | null;
  seekingGender: string | null;
  age: number | null;
  state: string | null;
  area: string | null;
  bio: string | null;
  work: string | null;
  intention: string | null;
  marriageTimeline: string | null;
  availableToMeet: boolean | null;
  activatedAt: string | null;
  withdrawnAt: string | null;
  photoCount: number;
  /** Positions of their profile photos, main photo first. */
  photoPositions: number[];
  promptCount: number;
  circles: { id: string; name: string | null; role: 'COORDINATOR' | 'MEMBER' }[];
}

export type AdminSignInMethod = 'EMAIL' | 'PHONE' | 'GOOGLE' | 'APPLE';

export interface AdminSafetyEvent {
  action: 'MATCHING_RESTRICTED' | 'SUSPENDED' | 'REINSTATED' | 'NO_ACTION';
  reasonCode: string;
  createdAt: string;
}

export interface AdminConsentSummary {
  type: string;
  status: 'GRANTED' | 'WITHDRAWN';
  policyVersion: string;
  grantedAt: string;
  withdrawnAt: string | null;
}

export interface AdminMemberDetail extends AdminMemberRow {
  /** UTC day (YYYY-MM-DD) of the latest session activity; null if never signed in. */
  lastActiveDay: string | null;
  signInMethods: AdminSignInMethod[];
  verification: {
    status: VerificationStatus;
    provider: string | null;
    /** Whether the provider gave us a reference. Never the evidence itself. */
    hasProviderReference: boolean;
    completedAt: string | null;
  };
  counts: {
    reportsMade: number;
    /** Only for SAFETY_REVIEWER and SUPER_ADMIN; null otherwise. Never who reported. */
    reportsAgainst: number | null;
    blocksMade: number;
    /** Only for SAFETY_REVIEWER and SUPER_ADMIN; null otherwise. */
    blockedBy: number | null;
    activeSessions: number;
    friends: number;
    circlesCoordinated: number;
    circlesJoined: number;
    openHelpRequests: number;
  };
  suspension: {
    suspended: boolean;
    /** Only for SAFETY_REVIEWER and SUPER_ADMIN; null otherwise (members are never told, ADR 0016). */
    matchingRestricted: boolean | null;
    /**
     * Safety decisions about the account, newest first. Support and operations see suspensions
     * and reinstatements only; safety reviewers and super admins also see matching restrictions.
     */
    history: AdminSafetyEvent[];
  };
  consents: AdminConsentSummary[];
  /** Who vouched for them (ADR 0064): the recommenders who let them into a circle or recommended them. */
  vouchedBy: AdminVouch[];
  /** SUPER_ADMIN only; null for every other role. */
  profile: AdminMemberProfile | null;
}

/** Reason codes a staff member can suspend for directly from the dashboard. */
export const ADMIN_SUSPEND_REASONS = [
  'HARASSMENT',
  'SEXUAL_CONTENT',
  'FRAUD',
  'IMPERSONATION',
  'UNDERAGE',
  'THREAT_TO_SAFETY',
  'REPEATED_REPORTS',
] as const satisfies readonly SafetyReasonCode[];
export type AdminSuspendReason = (typeof ADMIN_SUSPEND_REASONS)[number];

/** Reason codes for lifting a suspension. Defaults to APPEAL_UPHELD ("Appeal upheld / reinstated"). */
export const ADMIN_RESTORE_REASONS = [
  'APPEAL_UPHELD',
  'NOT_A_VIOLATION',
  'INSUFFICIENT_EVIDENCE',
] as const satisfies readonly SafetyReasonCode[];
export type AdminRestoreReason = (typeof ADMIN_RESTORE_REASONS)[number];

/** Internal note on a suspension: encrypted, never in audit logs, never shown back. */
export const ADMIN_SUSPEND_NOTE_MAX = 500;

export interface AdminSuspendRequest {
  reasonCode: AdminSuspendReason;
  note?: string;
}

export interface AdminRestoreRequest {
  reasonCode?: AdminRestoreReason;
}

export interface AdminSuspensionResult {
  userId: string;
  status: 'SUSPENDED' | 'ACTIVE';
  /** Sessions ended by a suspension (0 for a restore). */
  sessionsRevoked: number;
}

// ─── Circles ────────────────────────────────────────────────────────────────

/**
 * - FORMING: fewer than two members have joined; not visible or browsable yet (ADR 0036).
 * - OPEN: two or more members; visible to friends or members only.
 * - LISTED: open and public, in Find a Circle.
 * A circle left with nobody in it is closed by being deleted (ADR 0036), so there is no closed state.
 */
export type AdminCircleState = 'FORMING' | 'OPEN' | 'LISTED';
export const ADMIN_CIRCLE_STATES: readonly AdminCircleState[] = ['FORMING', 'OPEN', 'LISTED'];

export interface AdminCircleRow {
  id: string;
  /** The circle's own name; null when it follows the coordinator's name (not shown in the list). */
  name: string | null;
  state: AdminCircleState;
  createdAt: string;
  memberCount: number;
  coordinatorId: string;
  /** Super admins only (ADR 0062 amendment 4); null for every other role. */
  coordinatorName: string | null;
  sisterCircleActive: boolean;
  openJoinRequests: number;
  activePasses: number;
}

export interface AdminCircleDetail extends AdminCircleRow {
  coordinatorFirstName: string | null;
  visibility: 'PRIVATE' | 'FRIENDS' | 'PUBLIC';
  /** Only for SAFETY_REVIEWER and SUPER_ADMIN; null otherwise. `name` is for super admins only. */
  members: { userId: string; name: string | null; joinedAt: string | null }[] | null;
}

// ─── Operations lists ───────────────────────────────────────────────────────

export interface AdminInvitationRow {
  id: string;
  channel: InvitationChannel;
  status: InvitationStatus;
  createdAt: string;
  expiresAt: string;
}

export interface AdminInvitationList extends AdminPage<AdminInvitationRow> {
  /** All invitations ever, by status. */
  statusCounts: Record<InvitationStatus, number>;
}

/**
 * A friend set-up (ADR 0055):
 * - DRAFT: made, not sent. SENT: the friend hasn't said yes. SHOWN: shown in the circle.
 * - EXPIRED: its 30 days ended. CLAIMED: the friend signed up. CLOSED: "No thanks" or hidden.
 */
export type AdminFriendSetupState = 'DRAFT' | 'SENT' | 'SHOWN' | 'EXPIRED' | 'CLAIMED' | 'CLOSED';

export interface AdminFriendSetupRow {
  id: string;
  createdAt: string;
  state: AdminFriendSetupState;
  expiresAt: string | null;
}

export type AdminPassState = 'ACTIVE' | 'EXPIRED' | 'REVOKED';
export const ADMIN_PASS_STATES: readonly AdminPassState[] = ['ACTIVE', 'EXPIRED', 'REVOKED'];

export interface AdminPassRow {
  id: string;
  circleId: string;
  /** The circle's own name; null when it follows the coordinator's. */
  circleName: string | null;
  state: AdminPassState;
  startsAt: string;
  endsAt: string;
}

// ─── Trends and activity ────────────────────────────────────────────────────

export const TREND_METRICS = [
  'signups',
  'invitations_sent',
  'invitations_accepted',
  'circle_joins',
  'matches',
  'reports_opened',
  'verifications_completed',
] as const;
export type TrendMetric = (typeof TREND_METRICS)[number];

export const TREND_RANGES = ['7d', '30d', '90d'] as const;
export type TrendRange = (typeof TREND_RANGES)[number];
export const TREND_BUCKETS = ['day', 'week'] as const;
export type TrendBucket = (typeof TREND_BUCKETS)[number];

export interface TrendPoint {
  /** UTC start of the bucket (YYYY-MM-DD; weeks start on Monday). */
  bucketStart: string;
  /** null when suppressed (fewer than MIN_CELL_SIZE, or hidden to protect another bucket). */
  value: number | null;
  suppressed: boolean;
}

export interface TrendSeries {
  metric: TrendMetric;
  range: TrendRange;
  bucket: TrendBucket;
  from: string;
  to: string;
  /** OK, or NO_DATA when nothing at all happened in the window (every bucket is a real zero). */
  status: 'OK' | 'NO_DATA';
  /**
   * When the first record of this kind exists, as a UTC day; null if none ever. Buckets before it
   * are "before we had data", not zero activity.
   */
  firstRecordDay: string | null;
  minCellSize: number;
  points: TrendPoint[];
}

export const ACTIVITY_METRICS = ['signups', 'reports'] as const;
export type ActivityMetric = (typeof ACTIVITY_METRICS)[number];
/** Monday first, as in the grid's rows. */
export const ACTIVITY_WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export interface ActivityHeatmap {
  metric: ActivityMetric;
  range: TrendRange;
  timeZone: 'Africa/Lagos';
  from: string;
  to: string;
  status: 'OK' | 'NO_DATA';
  minCellSize: number;
  /** 7 rows (Monday..Sunday) × 24 columns (hour 0..23, Lagos time). null = suppressed. */
  cells: (number | null)[][];
  suppressed: boolean;
}
