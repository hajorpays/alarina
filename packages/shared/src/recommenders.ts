/**
 * Recommenders and vouches (ADR 0064). The MyAlárinà team approves recommenders; a recommender
 * vouches for a single by letting them into one of their circles or by recommending them. In a
 * vouched launch, that vouch (not an ID check) is what lets a single be seen, browse and chat.
 */

import type { VouchConfirm } from './vouch';

export type RecommenderStatus = 'PENDING' | 'APPROVED' | 'DECLINED' | 'PAUSED';

/** Your own standing as a recommender. */
export interface MyRecommenderStatus {
  /** The team approves recommenders. False: anyone may run a circle and recommend. */
  approvalRequired: boolean;
  /** NONE: never applied. */
  status: RecommenderStatus | 'NONE';
  /** You may run circles, let people in and recommend friends now. */
  canVouch: boolean;
  appliedAt: string | null;
  /** After a "not this time": when you may apply again. Null when you can apply now or need not. */
  canApplyAgainAt: string | null;
}

export const RECOMMENDER_ABOUT_MIN = 20;
export const RECOMMENDER_ABOUT_MAX = 400;
export const RECOMMENDER_HEARD_FROM_MAX = 80;

export interface RecommenderApplyRequest {
  /** A few lines about you and the singles you know. Only the MyAlárinà team reads it. */
  about: string;
  /** Optional: who told you about MyAlárinà. */
  heardFrom?: string;
  /** "I'll only vouch for people I know personally, and I'm accountable for who I bring in." */
  agree: true;
}

/** Why an application wasn't approved. Never shown as a judgement of the person. */
export const RECOMMENDER_DECLINE_REASONS = {
  NOT_ENOUGH_INFO: 'Not enough to go on yet',
  COULD_NOT_CONFIRM: "Couldn't confirm who they are",
  NOT_NOW: 'Not right now',
} as const;
export type RecommenderDeclineReason = keyof typeof RECOMMENDER_DECLINE_REASONS;

/** Why a recommender is paused. */
export const RECOMMENDER_PAUSE_REASONS = {
  REPORTS_ABOUT_MEMBERS: 'Reports about people they brought in',
  UNDER_REVIEW: 'Under review',
  THEIR_REQUEST: 'They asked',
} as const;
export type RecommenderPauseReason = keyof typeof RECOMMENDER_PAUSE_REASONS;

/** Who vouched for a member, as the team sees it on an account. */
export interface AdminVouch {
  recommenderId: string;
  /** The recommender's first name. */
  firstName: string | null;
  recommenderStatus: RecommenderStatus | null;
  how: 'CIRCLE' | 'RECOMMENDATION';
  /** The circle, when they were let into one. */
  circleName: string | null;
  /** What they confirmed (ADR 0084). */
  confirms: VouchConfirm[];
  since: string;
}

export interface AdminRecommenderRow {
  userId: string;
  firstName: string | null;
  emailMasked: string | null;
  /** SUPER_ADMIN only (absent for other roles). */
  email?: string | null;
  status: RecommenderStatus;
  appliedAt: string;
  decidedAt: string | null;
  reasonCode: string | null;
  /** People they vouched for: active members of their circles, and accepted recommendations. */
  vouchedFor: { circleMembers: number; recommendations: number };
  /** Reports made about the people they vouched for (never who reported). */
  reportsAboutVouched: number;
  /** Suspended accounts among the people they vouched for. */
  suspendedVouched: number;
}

export interface AdminRecommenderDetail extends AdminRecommenderRow {
  /** Their own words from the application. Audited on every view. */
  about: string | null;
  heardFrom: string | null;
  circles: { id: string; name: string | null; activeMembers: number }[];
  friends: number;
  accountCreatedAt: string;
}

export interface AdminRecommenderDecision {
  decision: 'APPROVE' | 'DECLINE' | 'PAUSE' | 'RESTORE';
  /** Required for DECLINE (a decline reason) and PAUSE (a pause reason). */
  reason?: RecommenderDeclineReason | RecommenderPauseReason;
}

/** Recommend a friend (ADR 0064): you must be friends, and an approved recommender. */
export interface FriendRecommendationRequest {
  friendId: string;
  relationship: string;
  acquaintance?: string;
  note?: string;
  /** What you personally know (ADR 0084). */
  confirms?: VouchConfirm[];
}
