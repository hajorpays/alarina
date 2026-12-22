/**
 * Something to be proud of (ADR 0072): matchmaker levels and badges, each from the member's own
 * actions only (who they vouched for, introduced, brought in; when they joined; who vouched for
 * them). Never from anyone else's outcome: not matches, not replies, not declines. Never a ranking.
 * Shown only to the member, who may share a card of it.
 */
export type IdentityLevelKey = 'ALARINA' | 'TRUSTED_ALARINA' | 'CIRCLE_BUILDER' | 'MASTER_ALARINA';
export type IdentityBadgeKey = 'FOUNDING_MEMBER' | 'VOUCHED_FOR' | 'BROUGHT_FRIENDS';

export interface IdentityProgress {
  have: number;
  need: number;
}

export interface IdentityLevel {
  key: IdentityLevelKey;
  title: string;
  /** What earns it, in a few words. */
  line: string;
  earned: boolean;
  progress: IdentityProgress[];
}

export interface IdentityBadge {
  key: IdentityBadgeKey;
  title: string;
  line: string;
  earned: boolean;
  progress: IdentityProgress | null;
}

export interface IdentityView {
  /** Shown to approved recommenders and anyone who has vouched for someone. */
  matchmaker: {
    show: boolean;
    /** The highest level earned, or null before the first vouch. */
    level: IdentityLevel | null;
    levels: IdentityLevel[];
    vouched: number;
    introduced: number;
    largestCircle: number;
  };
  badges: IdentityBadge[];
  /** Month and year they joined, for cards ("Since Dec 2026"). */
  since: string;
}
