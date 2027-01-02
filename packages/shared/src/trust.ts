/** Trust framework contracts and wording (CLAUDE.md §6.5–6.6, ADRs 0007, 0014). */

import type { AcquaintanceDuration, NomineeRelationship } from './nominations';
import type { VerificationStatus } from './participant';
import type { VouchConfirm } from './vouch';

// ─── Identity verification ───────────────────────────────────────────────────

export type VerificationProviderName = 'MOCK' | 'SMILE_ID' | 'DOJAH';

export const VERIFICATION_STATUS_TEXT: Record<VerificationStatus, string> = {
  NOT_STARTED: "You haven't verified your identity yet.",
  PENDING: "We're waiting for the result of your verification.",
  VERIFIED: 'Your identity is verified.',
  FAILED: "We couldn't verify your identity.",
  EXPIRED: 'Your verification has expired. Please verify again.',
  REQUIRES_REVIEW:
    'A member of our team is reviewing your verification. You don’t need to do anything.',
};

/** The person's own view of their verification. Never includes document details. */
export interface VerificationView {
  status: VerificationStatus;
  /** Plain-language explanation of the status. */
  message: string;
  provider: VerificationProviderName;
  /** True when the development mock is active: no real check happens. */
  mock: boolean;
  selfieVerified: boolean;
  startedAt: string | null;
  completedAt: string | null;
  /** When a VERIFIED result stops counting. */
  validUntil: string | null;
  canStart: boolean;
  attemptsRemaining: number;
}

export interface VerificationStarted {
  status: VerificationStatus;
  /** Hosted provider page to send the person to; null for the development mock. */
  redirectUrl: string | null;
  mock: boolean;
}

export type MockVerificationOutcome =
  'MATCH' | 'DOB_MISMATCH' | 'UNDER_18' | 'NO_MATCH' | 'INCONCLUSIVE';
export const MOCK_VERIFICATION_OUTCOMES: readonly MockVerificationOutcome[] = [
  'MATCH',
  'DOB_MISMATCH',
  'UNDER_18',
  'NO_MATCH',
  'INCONCLUSIVE',
];

export const REVIEW_REASONS = {
  DOB_MISMATCH: 'The date of birth on the ID differs from the one the person entered.',
  PROVIDER_INCONCLUSIVE: 'The provider could not give a clear result.',
  DUPLICATE_IDENTITY: 'The same ID is already verified on another account.',
  UNDER_18_ON_DOCUMENT: 'The ID shows the person is under 18.',
} as const;
export type ReviewReason = keyof typeof REVIEW_REASONS;

export const REVIEW_DECISION_REASONS = {
  DOCUMENT_CONFIRMED: { decision: 'APPROVED', label: 'Identity confirmed in the provider portal' },
  MINOR_DISCREPANCY: { decision: 'APPROVED', label: 'Minor discrepancy, identity is consistent' },
  PREVIOUS_ACCOUNT_CLOSED: {
    decision: 'APPROVED',
    label: 'Duplicate is an earlier account of the same person',
  },
  MISMATCH_CONFIRMED: { decision: 'REJECTED', label: 'Details do not match' },
  DUPLICATE_CONFIRMED: { decision: 'REJECTED', label: 'ID belongs to another account' },
  UNDER_18: { decision: 'REJECTED', label: 'Person is under 18' },
  INSUFFICIENT_EVIDENCE: { decision: 'REJECTED', label: 'Not enough evidence to confirm' },
} as const;
export type ReviewDecisionReason = keyof typeof REVIEW_DECISION_REASONS;
export type ReviewDecision = 'APPROVED' | 'REJECTED';

/**
 * A case in the reviewer queue. Pseudonymous on purpose: reviewers see the reason and the
 * provider reference, and inspect evidence in the provider's own portal. No name, phone,
 * NIN, date of birth or matchmaking answers (least privilege, CLAUDE.md §5.4).
 */
export interface VerificationCase {
  id: string;
  userId: string;
  provider: VerificationProviderName;
  providerRef: string;
  status: VerificationStatus;
  reason: ReviewReason | null;
  dobMatches: boolean | null;
  selfieVerified: boolean;
  resultCode: string | null;
  /** Other case(s) verified with the same document, for DUPLICATE_IDENTITY. */
  duplicateOf: string[];
  startedAt: string;
  completedAt: string | null;
  decision: ReviewDecision | null;
  decisionReason: ReviewDecisionReason | null;
  reviewedAt: string | null;
}

// ─── Recommendations (CLAUDE.md §6.5 B) ──────────────────────────────────────

export const MAX_RECOMMENDATION_NOTE = 500;

export type RecommendationStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'REVOKED';

/**
 * What a recommender may see. Accepting and declining both read as RESPONDED, so nobody learns
 * that a friend turned their recommendation down.
 */
export type RecommenderVisibleStatus = 'SENT' | 'RESPONDED' | 'WITHDRAWN';

export function recommenderVisibleStatus(s: RecommendationStatus): RecommenderVisibleStatus {
  if (s === 'PENDING') return 'SENT';
  if (s === 'REVOKED') return 'WITHDRAWN';
  return 'RESPONDED';
}

/** A recommendation as the person it is about sees it. */
export interface ReceivedRecommendation {
  id: string;
  /**
   * Null when the recommender chose not to be named to you; show `senderLabel(null,
   * relationship)` instead (e.g. "A friend").
   */
  recommenderName: string | null;
  relationship: NomineeRelationship;
  acquaintance: AcquaintanceDuration | null;
  note: string | null;
  /** What they confirm about you (ADR 0084): shown on your profile once you accept. */
  confirms: VouchConfirm[];
  status: 'PENDING' | 'ACCEPTED';
  /** Whether the note may be shown after mutual approval (never the recommender's name). */
  shareNote: boolean;
  createdAt: string;
}

/** A recommendation as its author sees it. */
export interface GivenRecommendation {
  id: string;
  status: RecommenderVisibleStatus;
  createdAt: string;
}

/** A guest recommender's private view of what they wrote (ADR 0030): status, never the answer. */
export interface GuestRecommendationView extends GivenRecommendation {
  participantName: string;
}

export interface CreateGuestRecommendationResponse {
  recommendation: GuestRecommendationView;
  manageUrl: string;
}

// ─── Credibility indicators (CLAUDE.md §6.6) ─────────────────────────────────

/**
 * Separate, plainly worded indicators. Never combined into a score, and never described as
 * proof of safety or character.
 */
export const CREDIBILITY_INDICATORS = {
  PHONE_VERIFIED: {
    label: 'Phone verified',
    description: 'Confirmed their phone number with a one-time code.',
  },
  IDENTITY_VERIFIED: {
    label: 'Identity verified',
    description:
      'Their NIN was checked by our verification partner. This confirms who they are, not their character.',
  },
  SELFIE_VERIFIED: {
    label: 'Selfie verified',
    description: 'A live selfie matched the photo on their identity record.',
  },
  FRIEND_RECOMMENDED: {
    label: 'Friend recommended',
    description: 'A friend recommended them. A recommendation is a personal view, not a guarantee.',
  },
  MULTIPLE_RECOMMENDATIONS: {
    label: 'Recommended by several friends',
    description: 'More than one friend recommended them. Still a personal view, not a guarantee.',
  },
  INTENTION_CONFIRMED: {
    label: 'Intention confirmed',
    description: 'They personally confirmed what kind of relationship they are looking for.',
  },
} as const;
export type CredibilityIndicator = keyof typeof CREDIBILITY_INDICATORS;

export interface CredibilityInput {
  phoneVerified: boolean;
  identityVerified: boolean;
  selfieVerified: boolean;
  /** Accepted recommendations from distinct friends. */
  acceptedRecommendations: number;
  intentionConfirmed: boolean;
}

export function credibilityIndicators(i: CredibilityInput): CredibilityIndicator[] {
  const out: CredibilityIndicator[] = [];
  if (i.phoneVerified) out.push('PHONE_VERIFIED');
  if (i.identityVerified) {
    out.push('IDENTITY_VERIFIED');
    // A selfie match only means something alongside a verified identity.
    if (i.selfieVerified) out.push('SELFIE_VERIFIED');
  }
  if (i.acceptedRecommendations >= 2) out.push('MULTIPLE_RECOMMENDATIONS');
  else if (i.acceptedRecommendations === 1) out.push('FRIEND_RECOMMENDED');
  if (i.intentionConfirmed) out.push('INTENTION_CONFIRMED');
  return out;
}
