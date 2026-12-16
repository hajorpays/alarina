/** Introduction and referral contracts (CLAUDE.md §6.9–6.10, ADRs 0005, 0006, 0015). */
import type { DisclosureItem, DisclosurePreview } from './participant';

export type ProposalType =
  | 'DIRECT_INTRODUCTION'
  | 'NETWORK_REFERRAL'
  | 'MULTI_PARTY_INTRODUCTION'
  | 'PLATFORM_DISCOVERED'
  | 'PARTICIPANT_REQUESTED'
  | 'CIRCLE_MATCH'
  | 'OPEN_MATCH';

export type ProposalStatus =
  | 'QUEUED'
  | 'AWAITING_RESPONSES'
  | 'CONFIRMED'
  | 'DECLINED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'BLOCKED'
  | 'WITHDRAWN';

/**
 * What a participant sees. Every ending — decline, expiry, withdrawal, block, cancellation — is
 * the same CLOSED state with the same words, so nobody learns who declined or why (ADR 0005).
 */
export type IntroductionStage = 'AWAITING_YOU' | 'AWAITING_THEM' | 'INTRODUCED' | 'CLOSED';

export const CLOSED_MESSAGE = "This introduction didn't move forward.";

export interface IntroductionSummary {
  id: string;
  stage: IntroductionStage;
  /** "Suggested by MyAlárinà", "Suggested by a friend" or the friend's name if they chose to share it. */
  source: string;
  respondBy: string | null;
  createdAt: string;
}

/**
 * A row in your introductions list. Nothing about the other person is included until you have
 * both said yes; then their first name, whether their photo may be shown, and the conversation.
 */
export interface IntroductionListItem extends IntroductionSummary {
  name: string | null;
  photo: boolean;
  conversationId: string | null;
}

export interface IntroductionDetail extends IntroductionSummary {
  /** Plain-language reasons, limited to what the other person allows at this stage. */
  reasons: string[];
  /** The suggesting friend's note, if any. */
  friendNote: string | null;
  /** What you may see about them now (anonymous before mutual approval). Empty once closed. */
  them: DisclosureItem[];
  /** Exactly what they will see about you, at each stage. */
  youShare: DisclosurePreview;
  closedMessage: string | null;
  /** The private conversation, once you have both said yes. */
  conversationId: string | null;
  /**
   * Whether their photo may be shown to you now: only after you have both said yes, and only if
   * they chose to share it (ADR 0027). Fetch it from `/introductions/:id/photo`.
   */
  theirPhoto: boolean;
}

/** Matchmakers and facilitators only ever see these two states (ADR 0005). */
export type FacilitatorVisibleStatus = 'IN_PROGRESS' | 'CLOSED';

export function facilitatorVisibleStatus(s: ProposalStatus): FacilitatorVisibleStatus {
  return s === 'QUEUED' || s === 'AWAITING_RESPONSES' ? 'IN_PROGRESS' : 'CLOSED';
}

export type FacilitatorRole = 'INITIATOR' | 'REFERRING_MATCHMAKER' | 'FACILITATOR';

/** A suggestion as a matchmaker sees it: the names they already know, and a coarse status. */
export interface SuggestionSummary {
  id: string;
  type: ProposalType;
  role: FacilitatorRole;
  /** Names the viewer already knows; someone from another matchmaker's circle is described, not named. */
  people: [string, string];
  status: FacilitatorVisibleStatus;
  createdAt: string;
  /**
   * You started it and it has run its course: you may check in (ADR 0043). The same whatever the
   * outcome, so it never shows whether they matched. `open`: a check-in chat that's still open.
   * `nextAt`: when you can ask again.
   */
  checkIn: { open: string | null; nextAt: string | null } | null;
}

/** Someone a matchmaker may put forward: a person who trusts them to suggest, or their own nominee. */
export interface SuggestablePerson {
  /** Opaque reference: `trust:<id>` or `nomination:<id>`. */
  ref: string;
  name: string;
  via: 'TRUSTED_CIRCLE' | 'NOMINATION' | 'CIRCLE';
  /** CIRCLE only: which of your circles they're in (ADR 0033: you may run several). */
  circleName?: string;
  /**
   * For their photo, which the photo route still checks (ADR 0031). Circle members and trust
   * grants only: never for a nomination, where it would show whether they joined.
   */
  userId?: string;
}

// ─── Network referrals (ADR 0006) ────────────────────────────────────────────

export type ReferralKind = 'MATCHMAKER_REFERRAL' | 'PARTICIPANT_REQUEST';
export type ReferralStatus =
  'PENDING' | 'EXPLORING' | 'SUGGESTED' | 'DECLINED' | 'REVOKED' | 'EXPIRED';

/** What the referrer sees. Never anything about the suggested person. */
export type ReferrerVisibleStatus = 'SENT' | 'OPENED' | 'SUGGESTED' | 'CLOSED';

export function referrerVisibleStatus(s: ReferralStatus): ReferrerVisibleStatus {
  switch (s) {
    case 'PENDING':
      return 'SENT';
    case 'EXPLORING':
      return 'OPENED';
    case 'SUGGESTED':
      return 'SUGGESTED';
    default:
      return 'CLOSED';
  }
}

/**
 * What an ask to a circle's coordinator is for (ADR 0044). Always one of these, never open-ended.
 * - MATCH: suggest one of their members for this person (an anonymous introduction).
 * - PASS: give this person a 24-hour pass to browse the circle.
 * - JOIN: invite this person to join the circle (they say yes first).
 */
export type ReferralAsk = 'MATCH' | 'PASS' | 'JOIN';

export const REFERRAL_ASKS: Record<ReferralAsk, { title: string; detail: string; icon: string }> = {
  MATCH: { title: 'Find a match', detail: 'They suggest one of their members', icon: 'heart' },
  PASS: { title: 'A pass to browse', detail: '24 hours to look around their circle', icon: 'ticket' },
  JOIN: { title: 'Invite to join', detail: 'They invite them in, and they say yes first', icon: 'personAdd' },
};

/** At most this many people in one ask. */
export const MAX_PEOPLE_PER_ASK = 3;

/** What the coordinator is asked, in their words ("Tola asked you to …"). */
export const REFERRAL_ASK_VERBS: Record<ReferralAsk, string> = {
  MATCH: 'suggest a match',
  PASS: 'give a pass',
  JOIN: 'invite someone in',
};

export interface ReferralSent {
  id: string;
  kind: ReferralKind;
  ask: ReferralAsk;
  /** The friend being referred (as the referrer knows them). */
  subjectName: string;
  /** The matchmaker it went to, once they have opened it. */
  recipientName: string | null;
  status: ReferrerVisibleStatus;
  createdAt: string;
  expiresAt: string;
}

/** Result of asking a circle about one to three people. Already-open asks are skipped. */
export interface AskResult {
  sent: number;
  skipped: number;
}

export interface ReferralCreated {
  referral: ReferralSent;
  /** Only for a referral shared as a link; null when it went straight to a circle's coordinator. */
  link: string | null;
  message: string | null;
  whatsappUrl: string | null;
}

/**
 * A circle you can ask for help: one run by a friend, or by a member of your own circle (and that
 * circle is one you're allowed to see, ADR 0033). The referral goes to its coordinator.
 */
export interface AskableCircle {
  circleId: string;
  name: string;
  ownerName: string;
  ownerId: string;
  cover: string | null;
  /** How you know the coordinator. */
  how: 'FRIEND' | 'YOUR_MEMBER';
  /** Their photo may be shown (the photo route still checks). */
  ownerPhoto: boolean;
}

/**
 * A referral as the receiving matchmaker sees it: who sent it, their note, and the referred
 * person's anonymous preview — never their name, contact or answers.
 */
export interface ReferralReceived {
  id: string;
  kind: ReferralKind;
  fromName: string;
  ask: ReferralAsk;
  /** The circle it's about (asks sent straight to a circle). */
  circleName: string | null;
  note: string | null;
  /** Anonymous preview of the person, as they allow it to be shown. */
  about: DisclosureItem[];
  status: ReferralStatus;
  createdAt: string;
  expiresAt: string;
}

export function referralLink(webBaseUrl: string, token: string): string {
  return `${webBaseUrl.replace(/\/+$/, '')}/r/${token}`;
}

export function referralMessage(fromName: string, link: string): string {
  return `${fromName} would like your help with a private introduction on MyAlárinà. Open this link to see more: ${link}`;
}

export const MAX_INTRODUCTION_NOTE = 400;

/** Someone you blocked. Named only if you had actually been introduced. */
export interface BlockView {
  id: string;
  label: string;
  createdAt: string;
}

// ─── Display labels ──────────────────────────────────────────────────────────

export const INTRODUCTION_STAGE_LABELS: Record<IntroductionStage, string> = {
  AWAITING_YOU: 'Waiting for your answer',
  AWAITING_THEM: 'Waiting for them',
  INTRODUCED: 'Introduced',
  CLOSED: 'Closed',
};

export const SUGGESTION_STATUS_LABELS: Record<FacilitatorVisibleStatus, string> = {
  IN_PROGRESS: 'In progress',
  CLOSED: 'Closed',
};

export const REFERRER_STATUS_LABELS: Record<ReferrerVisibleStatus, string> = {
  SENT: 'Link sent',
  OPENED: 'Being explored',
  SUGGESTED: 'They suggested someone',
  CLOSED: 'Closed',
};

export const PROPOSAL_TYPE_LABELS: Record<ProposalType, string> = {
  DIRECT_INTRODUCTION: 'Your introduction',
  NETWORK_REFERRAL: 'Referral',
  MULTI_PARTY_INTRODUCTION: 'Referral (passed on)',
  PLATFORM_DISCOVERED: 'Suggested by MyAlárinà',
  PARTICIPANT_REQUESTED: 'Asked for help',
  CIRCLE_MATCH: 'Circle match',
  OPEN_MATCH: 'Open match',
};
