/** Messaging, reporting, safety review and privacy-request contracts (CLAUDE.md §6.11, §6.13, ADRs 0010, 0016). */

// ─── Messaging (ADR 0010) ────────────────────────────────────────────────────

export const MAX_MESSAGE_LENGTH = 2000;

export type ConversationState = 'OPEN' | 'ENDED' | 'UNAVAILABLE';

export const CONVERSATION_STATE_MESSAGES: Record<Exclude<ConversationState, 'OPEN'>, string> = {
  ENDED: 'This conversation has ended.',
  UNAVAILABLE: 'This conversation is no longer available.',
};

export interface ConversationSummary {
  id: string;
  /**
   * MATCH: from an introduction or a circle match. FRIEND: two mutual friends (ADR 0036).
   * CHECK_IN: a matchmaker checking in on two people they matched (ADR 0043).
   */
  kind: 'MATCH' | 'FRIEND' | 'CHECK_IN';
  /** MATCH only: the introduction it came from (reports, blocking, their photo). */
  introductionId: string | null;
  /** FRIEND only: the friend (their profile is at /friends/:id). */
  friendId: string | null;
  /** Their first name (shared on mutual approval); null once the conversation is unavailable. */
  name: string | null;
  state: ConversationState;
  stateMessage: string | null;
  unread: number;
  lastMessageAt: string | null;
  /** The latest message, for the chat list preview. Null when there is none or it's unavailable. */
  lastMessage: { text: string; mine: boolean; read: boolean } | null;
  /** CHECK_IN only. */
  checkIn: CheckInState | null;
}

/** A check-in group chat (ADR 0043). Nobody is ever told that someone said "Not now". */
export interface CheckInState {
  /** You're the matchmaker who asked. */
  mine: boolean;
  /** Nobody has said yes yet; it closes at `expiresAt` if nobody does. */
  waiting: boolean;
  expiresAt: string | null;
  /** First names of everyone else in the chat. */
  people: string[];
}

/** "Can I check in?" waiting for your answer. */
export interface CheckInRequest {
  id: string;
  /** The matchmaker who asked (first name). */
  fromName: string;
  /** The person you were matched with (first name). */
  withName: string;
  expiresAt: string;
}

/** Check-ins close after this long unless someone says yes. */
export const CHECK_IN_WINDOW_HOURS = 24;
/** A new check-in on the same match, at most once in this many days. */
export const CHECK_IN_COOLDOWN_DAYS = 7;

export interface MessageView {
  id: string;
  mine: boolean;
  text: string;
  sentAt: string;
  /** Your own messages only: whether they have read it (between the two of you, like typing). */
  read: boolean;
  /** CHECK_IN only: who sent it (first name), since there are more than two of you. */
  senderName?: string | null;
}

export interface ConversationView extends ConversationSummary {
  /** Whether you have agreed to messaging (asked once, separately from introductions). */
  messagingConsented: boolean;
  canSend: boolean;
  messages: MessageView[];
  /** Pass as `before` to load older messages; null when there are none. */
  olderCursor: string | null;
}

// ─── Reports (CLAUDE.md §3.5, §6.11) ─────────────────────────────────────────

export const REPORT_CATEGORIES = {
  HARASSMENT: 'Harassment or threats',
  INAPPROPRIATE_CONTENT: 'Sexual or inappropriate messages',
  SCAM_OR_FRAUD: 'Asking for money, or a scam',
  FAKE_PROFILE: 'Not who they say they are',
  UNDERAGE: 'May be under 18',
  SAFETY_CONCERN: 'I feel unsafe',
  OTHER: 'Something else',
} as const;
export type ReportCategory = keyof typeof REPORT_CATEGORIES;
export const REPORT_CATEGORY_KEYS = Object.keys(REPORT_CATEGORIES) as ReportCategory[];

export const MAX_REPORT_DETAILS = 1000;

/** What a reporter sees. Never the outcome for the other person. */
export type ReporterVisibleStatus = 'RECEIVED' | 'REVIEWED';

export interface ReportReceipt {
  id: string;
  category: ReportCategory;
  status: ReporterVisibleStatus;
  createdAt: string;
}

// ─── Safety review (SAFETY_REVIEWER) ─────────────────────────────────────────

export const SAFETY_ACTIONS = {
  NO_ACTION: 'No action needed',
  MATCHING_RESTRICTED: 'Remove from matching',
  SUSPENDED: 'Suspend the account',
} as const;
export type SafetyAction = keyof typeof SAFETY_ACTIONS;
export const SAFETY_ACTION_KEYS = Object.keys(SAFETY_ACTIONS) as SafetyAction[];

/** Reason codes only — free text stays in the encrypted note, never in audit logs. */
export const SAFETY_REASON_CODES = {
  NOT_A_VIOLATION: 'Not a violation',
  INSUFFICIENT_EVIDENCE: 'Not enough information',
  HARASSMENT: 'Harassment',
  SEXUAL_CONTENT: 'Unwanted sexual content',
  FRAUD: 'Fraud or financial request',
  IMPERSONATION: 'Impersonation or fake identity',
  UNDERAGE: 'Under 18',
  THREAT_TO_SAFETY: 'Threat to safety',
  REPEATED_REPORTS: 'Repeated reports',
  APPEAL_UPHELD: 'Appeal upheld / reinstated',
} as const;
export type SafetyReasonCode = keyof typeof SAFETY_REASON_CODES;
export const SAFETY_REASON_KEYS = Object.keys(SAFETY_REASON_CODES) as SafetyReasonCode[];

/** Why a reviewer is opening content. Required for every case view (ADR 0010). */
export const ACCESS_PURPOSES = {
  INVESTIGATE_REPORT: 'Investigating this report',
  USER_SAFETY_EMERGENCY: 'Urgent risk to someone’s safety',
  LEGAL_REQUEST: 'A documented legal request',
} as const;
export type AccessPurpose = keyof typeof ACCESS_PURPOSES;
export const ACCESS_PURPOSE_KEYS = Object.keys(ACCESS_PURPOSES) as AccessPurpose[];

export type ReportStatus = 'OPEN' | 'IN_REVIEW' | 'RESOLVED';

export interface SafetyQueueItem {
  id: string;
  category: ReportCategory;
  status: ReportStatus;
  createdAt: string;
  /** Pseudonymous reference to the reported person, stable across their reports. */
  subjectRef: string;
  reportsAgainstSubject: number;
  hasDetails: boolean;
  evidenceMessages: number;
  legalHold: boolean;
}

export interface SafetyEvidenceMessage {
  from: 'REPORTER' | 'REPORTED';
  text: string;
  sentAt: string;
}

export interface SafetyCaseView extends SafetyQueueItem {
  details: string | null;
  evidence: SafetyEvidenceMessage[];
  subject: {
    accountStatus: string;
    restrictedFromMatching: boolean;
    memberSince: string;
    identityVerified: boolean;
    previousActions: {
      action: SafetyAction | 'REINSTATED';
      reasonCode: string;
      createdAt: string;
    }[];
  };
  resolution: { action: SafetyAction; reasonCode: string; resolvedAt: string } | null;
}

/** First 12 hex characters of a SHA-256 of the user id — enough to group, not to identify. */
export const SUBJECT_REF_LENGTH = 12;

// ─── Privacy requests (CLAUDE.md §11, NDPA 2023) ─────────────────────────────

export const PRIVACY_REQUEST_TYPES = {
  ACCESS: 'A copy of my data',
  CORRECTION: 'Correct something',
  OBJECTION: 'Object to how my data is used',
  DELETION: 'Delete my account',
} as const;
export type PrivacyRequestType = keyof typeof PRIVACY_REQUEST_TYPES;
export type PrivacyRequestStatus = 'RECEIVED' | 'IN_PROGRESS' | 'COMPLETED' | 'REJECTED';

export const PRIVACY_REQUEST_STATUS_LABELS: Record<PrivacyRequestStatus, string> = {
  RECEIVED: 'Received',
  IN_PROGRESS: 'Being handled',
  COMPLETED: 'Completed',
  REJECTED: 'Closed — see the reply',
};

export const MAX_PRIVACY_DETAILS = 1000;

export interface PrivacyRequestView {
  id: string;
  type: PrivacyRequestType;
  status: PrivacyRequestStatus;
  details: string | null;
  response: string | null;
  createdAt: string;
  completedAt: string | null;
}

/** Support-agent queue entry: the request and how to reach the person, nothing else. */
export interface PrivacyRequestAdminView extends PrivacyRequestView {
  requesterName: string | null;
  requesterPhoneMasked: string;
}

/** Typed confirmation for self-serve account deletion. */
export const DELETE_ACCOUNT_CONFIRMATION = 'DELETE MY ACCOUNT';

/** Consents a person may withdraw directly from privacy settings. */
export const WITHDRAWABLE_CONSENTS = ['MESSAGING', 'MARKETING_COMMUNICATIONS'] as const;
export type WithdrawableConsent = (typeof WITHDRAWABLE_CONSENTS)[number];
