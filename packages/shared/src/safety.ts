/** Messaging, reporting, safety review and privacy-request contracts (CLAUDE.md §6.11, §6.13, ADRs 0010, 0016). */

// ─── Messaging (ADR 0010) ────────────────────────────────────────────────────

export const MAX_MESSAGE_LENGTH = 2000;

// ─── Rich chats (ADR 0052) ───────────────────────────────────────────────────

export type MessageKind = 'TEXT' | 'PHOTO' | 'VIDEO' | 'VOICE' | 'SCREENSHOT' | 'TIMER' | 'STICKER';

// ─── Snap-style chat (ADR 0057) ──────────────────────────────────────────────

/** A sent text can be edited for this long; it then shows "Edited". */
export const EDIT_MESSAGE_MINUTES = 5;
/** After a view-once photo or video closes, it can be replayed once within this window. */
export const REPLAY_WINDOW_SECONDS = 300;
/** A streak shows once two people have both written on this many days in a row. */
export const STREAK_SHOWS_AT = 3;
/** Muting a chat: for 8 hours, a week, or until you unmute. */
export const MUTE_OPTIONS = { HOURS_8: '8 hours', WEEK: '1 week', ALWAYS: 'Until I turn it back on' } as const;
export type MuteOption = keyof typeof MUTE_OPTIONS | 'OFF';

/**
 * Our own stickers: big, simple emoji, sent as their key (so a sticker can't carry anything else).
 * Never photos of people.
 */
export const STICKERS = {
  heart: '❤️', smitten: '🥰', laugh: '😂', blush: '😊', wink: '😉', cool: '😎', hug: '🤗', think: '🤔',
  wow: '😮', shy: '🙈', pray: '🙏', clap: '👏', thumbs: '👍', wave: '👋', party: '🎉', sparkles: '✨',
  rose: '🌹', sun: '☀️', coffee: '☕', food: '🍲', music: '🎶', fire: '🔥', hundred: '💯', moon: '🌙',
} as const;
export type StickerKey = keyof typeof STICKERS;
export const STICKER_KEYS = Object.keys(STICKERS) as StickerKey[];

/** The reactions on offer: a short fixed set, so a reaction can't carry a message of its own. */
export const MESSAGE_REACTIONS = ['❤️', '😂', '😮', '😢', '🙏', '👍'] as const;
export type MessageReactionEmoji = (typeof MESSAGE_REACTIONS)[number];

/** "Delete for everyone" works on your own messages for this long after sending (as WhatsApp). */
export const DELETE_FOR_EVERYONE_HOURS = 48;

/**
 * Disappearing-message settings, in seconds (0 = off). -1 = after viewing (ADR 0057): a message is
 * deleted once everyone has seen it and left the chat, unless someone saved it. New chats start
 * on -1, like Snapchat.
 */
export const DISAPPEAR_AFTER_VIEWING = -1;
export const DISAPPEAR_OPTIONS = [-1, 0, 86_400, 604_800] as const;
export type DisappearSeconds = (typeof DISAPPEAR_OPTIONS)[number];
export const DISAPPEAR_LABELS: Record<DisappearSeconds, string> = { [-1]: 'After viewing', 0: 'Off', 86_400: '24 hours', 604_800: '7 days' };

/** Upload limits per kind. Photos are JPEG; videos and voice notes are MP4/M4A. */
export const MEDIA_LIMITS = {
  PHOTO: { bytes: 3 * 1024 * 1024, types: ['image/jpeg'] },
  VIDEO: { bytes: 16 * 1024 * 1024, seconds: 60, types: ['video/mp4', 'video/quicktime'] },
  VOICE: { bytes: 4 * 1024 * 1024, seconds: 300, types: ['audio/mp4', 'audio/m4a', 'audio/x-m4a'] },
} as const;
export type MediaKind = keyof typeof MEDIA_LIMITS;

/** A view-once photo or video can be looked at for this long after opening, then it's gone. */
export const VIEW_ONCE_WINDOW_SECONDS = 120;
/** Unopened view-once items are deleted after this many days. */
export const VIEW_ONCE_EXPIRY_DAYS = 30;

/**
 * A message's media, without the bytes (fetched separately, never by public URL).
 * View-once, for a recipient: READY until they've looked, then OPENED. For the sender: SENT until
 * someone has looked, then OPENED (they can't reopen it). GONE: deleted, expired or purged.
 */
export interface MessageMediaView {
  mime: string;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  viewOnce: boolean;
  /** REPLAY: you've looked, and can look once more for a few minutes (ADR 0057). */
  state: 'READY' | 'SENT' | 'OPENED' | 'REPLAY' | 'GONE';
  /** Sender only: someone replayed it. */
  replayed?: boolean;
  /** Recipient only: our photo check thought it may be sexual, so it's blurred until you choose to look (ADR 0058). */
  sensitive?: boolean;
}

export interface ReactionView {
  emoji: string;
  count: number;
  /** You reacted with this one. */
  mine: boolean;
}

/** What a reply shows of the message it answers. */
export interface ReplyPreview {
  id: string;
  mine: boolean;
  /** CHECK_IN only: who sent it. */
  senderName: string | null;
  kind: MessageKind;
  /** Text, or null for media and deleted messages. */
  text: string | null;
  deleted: boolean;
}

/** Your own per-chat settings: archive and favourites (ADR 0052), mute (ADR 0057). */
export interface ConversationPrefs {
  archived?: boolean;
  favourite?: boolean;
  mute?: MuteOption;
}

/** A starred message, with the chat it's in. */
export interface StarredMessage {
  conversationId: string;
  /** The chat's name as your list shows it. */
  name: string | null;
  kind: ConversationSummary['kind'];
  message: MessageView;
}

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
   * CIRCLE: two members of the same circle, both shown there (ADR 0053).
   */
  kind: 'MATCH' | 'FRIEND' | 'CHECK_IN' | 'CIRCLE';
  /** MATCH only: the introduction it came from (reports, blocking, their photo). */
  introductionId: string | null;
  /** FRIEND only: the friend (their profile is at /friends/:id). */
  friendId: string | null;
  /** CIRCLE only: the other member, and the circle the chat started in. */
  memberId: string | null;
  circleId: string | null;
  /** Their first name (shared on mutual approval); null once the conversation is unavailable. */
  name: string | null;
  state: ConversationState;
  stateMessage: string | null;
  unread: number;
  lastMessageAt: string | null;
  /** The latest message, for the chat list preview. Null when there is none or it's unavailable. */
  lastMessage: { text: string; mine: boolean; read: boolean; kind: MessageKind; deleted: boolean; senderName: string | null } | null;
  /** CHECK_IN only. */
  checkIn: CheckInState | null;
  /** Yours only (ADR 0052). */
  archived: boolean;
  favourite: boolean;
  /** Disappearing messages for this chat, in seconds; 0 when off; -1 after viewing. */
  disappearSeconds: number;
  /** Yours only: notifications off until then (null = on). */
  mutedUntil: string | null;
  /** Days in a row you've both written (shown from STREAK_SHOWS_AT); 0 when none. */
  streak: number;
  /** The streak ends tonight unless you both write today. */
  streakEnding: boolean;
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
  kind: MessageKind;
  /** Text; "" for media; for TIMER, the seconds; "" once deleted. */
  text: string;
  sentAt: string;
  /** Your own messages only: whether they have read it (between the two of you, like typing). */
  read: boolean;
  /** CHECK_IN only: who sent it (first name), since there are more than two of you. */
  senderName?: string | null;
  /** Deleted for everyone: shows "This message was deleted". */
  deleted: boolean;
  replyTo: ReplyPreview | null;
  media: MessageMediaView | null;
  starred: boolean;
  reactions: ReactionView[];
  /** Disappearing messages: when this one goes. */
  expiresAt: string | null;
  /** Your own, recent enough to delete for everyone. */
  canDeleteForEveryone: boolean;
  /** Changed after sending (ADR 0057). */
  edited?: boolean;
  /** Your own text, still within EDIT_MESSAGE_MINUTES. */
  canEdit?: boolean;
  /** Saved in the chat: it stays, whatever the disappearing setting, until someone unsaves it. */
  saved?: boolean;
  /** Can be saved in the chat (not a view-once item or a notice). */
  canSave?: boolean;
}

export interface ConversationView extends ConversationSummary {
  /** Whether you have agreed to messaging (asked once, separately from introductions). */
  messagingConsented: boolean;
  /** A dating chat needs a verified ID before you can send (ADR 0046). */
  needsVerification: boolean;
  canSend: boolean;
  /**
   * Match and circle chats: photos and videos unlock once both people agree (keeps unsolicited
   * photos out). Friend chats don't need it (`required` false).
   */
  photos: { required: boolean; mine: boolean; theirs: boolean };
  messages: MessageView[];
  /** Pass as `before` to load older messages; null when there are none. */
  olderCursor: string | null;
}

// ─── Reports (CLAUDE.md §3.5, §6.11) ─────────────────────────────────────────

export const REPORT_CATEGORIES = {
  HARASSMENT: 'Harassment or threats',
  INAPPROPRIATE_CONTENT: 'Sexual or inappropriate messages',
  /** Here for sex or paid dating, not a relationship (kept apart so it can be counted). */
  HOOKUP_OR_PAID: 'Looking for sex or paid dating',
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

/** A photo, video or voice note copied into a report (ADR 0052); opened one at a time, audited. */
export interface SafetyEvidenceMedia {
  id: string;
  from: 'REPORTER' | 'REPORTED';
  kind: 'PHOTO' | 'VIDEO' | 'VOICE';
  mime: string;
  sentAt: string;
}

export interface SafetyCaseView extends SafetyQueueItem {
  details: string | null;
  evidence: SafetyEvidenceMessage[];
  evidenceMedia: SafetyEvidenceMedia[];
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
