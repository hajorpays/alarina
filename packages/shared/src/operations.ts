/** Operational controls, appeals and feedback (ADR 0020). */

// ─── Pause switches ────────────────────────────────────────────────────────

/**
 * Surfaces an operator can pause at once during an incident, without a deploy. Safety and
 * privacy routes (reports, blocks, export, deletion, sign-out) can never be paused.
 */
export const PAUSABLE_SURFACES = {
  NOMINATIONS: 'New nominations and invitations',
  INTRODUCTION_PROPOSALS: 'New friend introductions and referrals',
  MATCHING_ENGINE: 'Platform matching runs',
  MESSAGING: 'Sending messages',
  TEXT_ALERTS: 'Email and push nudges',
} as const;
export type PausableSurface = keyof typeof PAUSABLE_SURFACES;
export const PAUSABLE_SURFACE_KEYS = Object.keys(PAUSABLE_SURFACES) as PausableSurface[];

export interface PauseView {
  surface: PausableSurface;
  label: string;
  paused: boolean;
  updatedAt: string | null;
}

/**
 * The operations overview (ADR 0020): totals only, never people. What an operator needs to see
 * at a glance: is everything running, how busy is it, and is anything waiting on staff.
 */
export interface OpsOverview {
  checkedAt: string;
  people: {
    /** Real people only: no staff, no App Store review world. */
    members: number;
    newThisWeek: number;
    activeProfiles: number;
    openSingles: number;
    suspended: number;
    /** Staff accounts, counted apart from members. */
    staff: number;
    /** Fictional App Store review accounts (ADR 0060), counted apart from members. */
    reviewDemo: number;
  };
  activity: { signedInToday: number; messagesToday: number; circles: number; circlesThisWeek: number; introductionsWaiting: number; matchesThisWeek: number };
  queues: { reportsOpen: number; verificationsToReview: number };
  pauses: PauseView[];
}

// ─── Support ───────────────────────────────────────────────────────────────

export const SIGN_OUT_REASONS = {
  MEMBER_REQUEST: 'The member asked (lost access to a device)',
  LOST_DEVICE: 'Lost or stolen phone',
  SUSPECTED_COMPROMISE: 'Suspected account takeover',
} as const;
export type SignOutReason = keyof typeof SIGN_OUT_REASONS;

// ─── Appeals ───────────────────────────────────────────────────────────────

export const MIN_APPEAL_DETAILS = 20;
export const MAX_APPEAL_DETAILS = 1000;

export type AppealStatus = 'RECEIVED' | 'DECISION_KEPT' | 'DECISION_REVERSED';

export const APPEAL_STATUS_LABELS: Record<AppealStatus, string> = {
  RECEIVED: 'Received — a different reviewer will look at it',
  DECISION_KEPT: 'Reviewed — the decision stands',
  DECISION_REVERSED: 'Reviewed — the decision was reversed',
};

/** Extra fields on an ACCOUNT_UNAVAILABLE sign-in error, shown only to the phone's owner. */
export interface SuspendedSignIn {
  /** Present when an appeal can be made: single use, 15 minutes. */
  appealToken?: string;
  appealStatus?: AppealStatus;
}

export interface AppealQueueItem {
  id: string;
  /** Pseudonymous reference, as in the safety queue. */
  subjectRef: string;
  action: string;
  reasonCode: string;
  decidedAt: string;
  details: string | null;
  appealedAt: string;
  status: AppealStatus;
}

// ─── Feedback ──────────────────────────────────────────────────────────────

export const FEEDBACK_TOPICS = {
  INVITATIONS: 'Invitations',
  INTRODUCTIONS: 'Introductions',
  MESSAGING: 'Messaging',
  PRIVACY: 'Privacy and safety',
  OVERALL: 'MyAlárinà overall',
} as const;
export type FeedbackTopic = keyof typeof FEEDBACK_TOPICS;
export const FEEDBACK_TOPIC_KEYS = Object.keys(FEEDBACK_TOPICS) as FeedbackTopic[];
export const FEEDBACK_RATINGS = [1, 2, 3, 4, 5] as const;
export const FEEDBACK_RATING_LABELS: Record<string, string> = {
  '1': 'Not good',
  '2': 'Could be better',
  '3': 'Okay',
  '4': 'Good',
  '5': 'Very good',
};
