import type {
  AdminFriendSetupState,
  AdminPassState,
  InvitationStatus,
  PausableSurface,
  PauseView,
  ProposalStatus,
  ProposalType,
  ReferralKind,
  ReferralStatus,
} from '@alarina/shared';

export type Tone = 'ok' | 'warn' | 'bad' | 'accent' | 'neutral';

/** What pausing each surface stops, in plain words (ADR 0020). Safety and privacy never pause. */
export const PAUSE_EFFECTS: Record<PausableSurface, { title: string; stops: string; resumes: string }> = {
  NOMINATIONS: {
    title: 'Nominations & invitations',
    stops: 'Members can’t nominate friends or resend invitations. Links already sent keep working.',
    resumes: 'Members can nominate friends and resend invitations again.',
  },
  INTRODUCTION_PROPOSALS: {
    title: 'Introductions & referrals',
    stops: 'No new friend introductions or referrals can be made. Ones already open carry on.',
    resumes: 'Friends can suggest introductions and referrals again.',
  },
  MATCHING_ENGINE: {
    title: 'Matching runs',
    stops: 'The matching engine stops suggesting new pairs. Expiry still tidies up as normal.',
    resumes: 'The matching engine runs on its schedule again.',
  },
  MESSAGING: {
    title: 'Messaging',
    stops: 'Nobody can send messages. Conversations stay readable, and reports still work.',
    resumes: 'Members can send messages again.',
  },
  TEXT_ALERTS: {
    title: 'Text nudges',
    stops: 'Out-of-app nudges wait. They go out, checked again, when you resume.',
    resumes: 'Waiting nudges go out again, each checked again first.',
  },
};

/** Header chip for the switches: "All running", "1 paused" or "—" while loading. */
export function pauseSummary(pauses: readonly Pick<PauseView, 'paused'>[] | undefined): { label: string; tone: Tone } {
  if (!pauses) return { label: '—', tone: 'neutral' };
  const paused = pauses.filter((p) => p.paused).length;
  if (paused === 0) return { label: 'All running', tone: 'ok' };
  return { label: `${paused} paused`, tone: 'bad' };
}

// ─── Matching run ───────────────────────────────────────────────────────────

export type MatchingRunReason = 'PAIRINGS_NOT_CONFIGURED' | 'PAUSED' | 'PROPOSALS_OFF';

/** Mirrors MatchingRunResult in apps/api/src/matching/matching.service.ts. */
export interface MatchingRunResult {
  ran: boolean;
  reason?: MatchingRunReason;
  expired: number;
  activated: number;
  evaluated: number;
  eligible: number;
  proposed: number;
}

/** A plain line for the outcome of a run. */
export function runHeadline(r: MatchingRunResult): string {
  if (r.ran) {
    return r.proposed === 0 ? 'Run complete. No new pairs this time.' : `Run complete. ${r.proposed} new ${r.proposed === 1 ? 'pair' : 'pairs'} suggested.`;
  }
  switch (r.reason) {
    case 'PAUSED':
      return 'Tidy-up ran. Discovery is paused, so no new pairs.';
    case 'PROPOSALS_OFF':
      return 'Tidy-up ran. Platform suggestions are off; open singles are ordered in Discover instead.';
    case 'PAIRINGS_NOT_CONFIGURED':
      return 'Tidy-up ran. Discovery waits until pairings are decided.';
    default:
      return 'Tidy-up ran. Discovery didn’t run.';
  }
}

// ─── Introductions and referrals (shapes from matching-admin.controller.ts) ──

export interface AdminIntroductionParty {
  userId: string | null;
  joined: boolean;
  fromNomination: boolean;
  response: 'PENDING' | 'APPROVED' | 'DECLINED';
  respondedAt: string | null;
}

export interface AdminIntroduction {
  id: string;
  type: ProposalType;
  status: ProposalStatus;
  engineVersion: string | null;
  candidateId: string | null;
  referralId: string | null;
  createdAt: string;
  activatedAt: string | null;
  confirmedAt: string | null;
  closedAt: string | null;
  expiresAt: string;
  parties: AdminIntroductionParty[];
  facilitators: { userId: string; role: 'INITIATOR' | 'REFERRING_MATCHMAKER' | 'FACILITATOR'; createdAt: string }[];
  disclosureEvents: number;
}

export interface AdminReferral {
  id: string;
  kind: ReferralKind;
  status: ReferralStatus;
  referrerId: string;
  subjectId: string | null;
  recipientId: string | null;
  parentId: string | null;
  proposalId: string | null;
  createdAt: string;
  respondedAt: string | null;
  closedAt: string | null;
  expiresAt: string;
}

export const PROPOSAL_TYPE: Record<ProposalType, string> = {
  DIRECT_INTRODUCTION: 'Direct',
  NETWORK_REFERRAL: 'Network referral',
  MULTI_PARTY_INTRODUCTION: 'Multi-party',
  PLATFORM_DISCOVERED: 'Platform',
  PARTICIPANT_REQUESTED: 'Asked for help',
  CIRCLE_MATCH: 'Circle match',
  OPEN_MATCH: 'Open match',
};

export const PROPOSAL_STATUS: Record<ProposalStatus, { label: string; tone: Tone }> = {
  QUEUED: { label: 'Queued', tone: 'neutral' },
  AWAITING_RESPONSES: { label: 'Awaiting', tone: 'warn' },
  CONFIRMED: { label: 'Confirmed', tone: 'ok' },
  DECLINED: { label: 'Closed', tone: 'neutral' },
  EXPIRED: { label: 'Expired', tone: 'neutral' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
  BLOCKED: { label: 'Blocked', tone: 'bad' },
  WITHDRAWN: { label: 'Withdrawn', tone: 'neutral' },
};

export const REFERRAL_KIND: Record<ReferralKind, string> = {
  MATCHMAKER_REFERRAL: 'Matchmaker referral',
  PARTICIPANT_REQUEST: 'Asked for help',
};

export const REFERRAL_STATUS: Record<ReferralStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Pending', tone: 'warn' },
  EXPLORING: { label: 'Exploring', tone: 'accent' },
  SUGGESTED: { label: 'Suggested', tone: 'ok' },
  DECLINED: { label: 'Declined', tone: 'neutral' },
  REVOKED: { label: 'Revoked', tone: 'neutral' },
  EXPIRED: { label: 'Expired', tone: 'neutral' },
};

/**
 * "2 of 2 joined · 1 answered" — counts only. Says "answered", never "approved" or "declined",
 * so a closed introduction doesn't reveal who said no (CLAUDE.md §3.3).
 */
export function partySummary(parties: readonly Pick<AdminIntroductionParty, 'joined' | 'response'>[]): string {
  const joined = parties.filter((p) => p.joined).length;
  const answered = parties.filter((p) => p.response !== 'PENDING').length;
  return `${joined} of ${parties.length} joined · ${answered} answered`;
}

/** Counts by a key, in the order the keys are listed (for summary tiles). */
export function countBy<T, K extends string>(rows: readonly T[], keys: readonly K[], pick: (r: T) => K): Record<K, number> {
  const out = Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;
  for (const r of rows) {
    const k = pick(r);
    if (k in out) out[k] += 1;
  }
  return out;
}

// ─── Invitations, set-ups and passes (ADR 0062 lists) ──────────────────────

export const INVITATION_STATUS: Record<InvitationStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Pending', tone: 'warn' },
  ACCEPTED: { label: 'Accepted', tone: 'ok' },
  DECLINED: { label: 'Declined', tone: 'neutral' },
  EXPIRED: { label: 'Expired', tone: 'neutral' },
  WITHDRAWN: { label: 'Withdrawn', tone: 'neutral' },
};

export const INVITATION_CHANNEL: Record<string, string> = {
  WHATSAPP_LINK: 'WhatsApp link',
  SMS: 'Text',
  EMAIL: 'Email',
  LINK: 'Private link',
};

export const SETUP_STATE: Record<AdminFriendSetupState, { label: string; tone: Tone }> = {
  DRAFT: { label: 'Draft', tone: 'neutral' },
  SENT: { label: 'Sent', tone: 'warn' },
  SHOWN: { label: 'Shown', tone: 'ok' },
  EXPIRED: { label: 'Expired', tone: 'neutral' },
  CLAIMED: { label: 'Claimed', tone: 'accent' },
  CLOSED: { label: 'Closed', tone: 'neutral' },
};

export const PASS_STATE: Record<AdminPassState, { label: string; tone: Tone }> = {
  ACTIVE: { label: 'Active', tone: 'ok' },
  EXPIRED: { label: 'Expired', tone: 'neutral' },
  REVOKED: { label: 'Revoked', tone: 'bad' },
};
