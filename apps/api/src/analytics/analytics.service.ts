import { HttpStatus, Injectable } from '@nestjs/common';
import type { ProposalType } from '@prisma/client';
import {
  INTENTION_LABELS,
  NIGERIAN_STATES,
  MAX_ANALYTICS_DAYS,
  PILOT_HYPOTHESES,
  PROPOSAL_TYPE_LABELS,
  REPORT_CATEGORIES,
  ageBand,
  count,
  isValidIsoDate,
  median,
  notTracked,
  FEEDBACK_RATING_LABELS,
  rate,
  smallestCell,
  suppress,
  type AnalyticsReport,
} from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import type { AuthContext } from '../common/request-context';
import { MatchingService } from '../matching/matching.service';
import { PrismaService } from '../prisma/prisma.service';

const DAY = 86_400_000;
const AGE_BANDS = ['18–24', '25–29', '30–34', '35–39', '40–44', '45–49', '50+'];
const PROPOSAL_TYPES: ProposalType[] = [
  'PLATFORM_DISCOVERED',
  'DIRECT_INTRODUCTION',
  'NETWORK_REFERRAL',
  'MULTI_PARTY_INTRODUCTION',
  'PARTICIPANT_REQUESTED',
  'CIRCLE_MATCH',
  'OPEN_MATCH',
];
/** Closed without both saying yes, i.e. a resolved "no". */
// WITHDRAWN without confirmedAt = someone stepped back before both approved: a resolved "no".
const RESOLVED_NO = ['DECLINED', 'EXPIRED', 'CANCELLED', 'BLOCKED', 'WITHDRAWN'] as const;

/**
 * Pilot analytics (CLAUDE.md §6.14, ADR 0018). Read-only aggregates for ANALYST and SUPER_ADMIN.
 * Nothing here returns an identifier, a name or a per-person row; breakdowns are suppressed below
 * MIN_CELL_SIZE; metrics the product does not collect are NOT_TRACKED, never zero. Each view is
 * audited. Definitions are documented in docs/operations/analytics.md.
 */
@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly matching: MatchingService,
    private readonly audit: AuditService,
  ) {}

  window(from?: string, to?: string, now = new Date()): { from: Date; to: Date } {
    const bad = () =>
      new AppError(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_FAILED',
        `Use dates as YYYY-MM-DD, with "from" before "to", at most ${MAX_ANALYTICS_DAYS} days apart.`,
      );
    if ((from && !isValidIsoDate(from)) || (to && !isValidIsoDate(to))) throw bad();
    // Dates are whole UTC days; "to" is inclusive.
    const end = to ? new Date(Date.parse(`${to}T00:00:00Z`) + DAY) : now;
    const start = from ? new Date(`${from}T00:00:00Z`) : new Date(end.getTime() - 30 * DAY);
    if (start >= end || end.getTime() - start.getTime() > MAX_ANALYTICS_DAYS * DAY) throw bad();
    return { from: start, to: end };
  }

  async report(
    actor: AuthContext,
    range: { from?: string; to?: string },
    requestId?: string,
  ): Promise<AnalyticsReport> {
    const now = new Date();
    // Small groups are hidden, except from super admins, who can open every account anyway.
    const min = smallestCell(actor.roles);
    const { from, to } = this.window(range.from, range.to, now);
    const W = { gte: from, lt: to };
    const db = this.prisma;

    // ─── Acquisition ───────────────────────────────────────────────────────
    const [nominations, initiated, referralsSent] = await Promise.all([
      db.nomination.findMany({ where: { createdAt: W }, select: { nominatorId: true } }),
      db.introductionFacilitator.findMany({
        where: { createdAt: W, role: 'INITIATOR' },
        select: { userId: true },
      }),
      db.networkReferral.findMany({
        where: { createdAt: W, kind: 'MATCHMAKER_REFERRAL' },
        select: { referrerId: true, status: true },
      }),
    ]);
    const actions = new Map<string, number>();
    for (const id of [
      ...nominations.map((n) => n.nominatorId),
      ...initiated.map((i) => i.userId),
      ...referralsSent.map((r) => r.referrerId),
    ]) {
      actions.set(id, (actions.get(id) ?? 0) + 1);
    }
    const activeMatchmakers = actions.size;
    const repeat = [...actions.values()].filter((n) => n >= 2).length;

    const recruited = await db.user.count({
      where: {
        createdAt: W,
        status: { not: 'DELETED' },
        OR: [
          { nominations: { some: {} } },
          { facilitations: { some: { role: 'INITIATOR' } } },
          { referralsSent: { some: { kind: 'MATCHMAKER_REFERRAL' } } },
        ],
      },
    });

    const invitations = await db.invitation.groupBy({
      by: ['status'],
      where: { createdAt: W },
      _count: { _all: true },
    });
    const inv = (s: string) => invitations.find((i) => i.status === s)?._count._all ?? 0;
    const invAccepted = inv('ACCEPTED');
    const invResolved = invAccepted + inv('DECLINED') + inv('EXPIRED');

    const refAccepted = referralsSent.filter(
      (r) => r.status === 'EXPLORING' || r.status === 'SUGGESTED',
    ).length;
    const refResolved =
      refAccepted +
      referralsSent.filter((r) => r.status === 'DECLINED' || r.status === 'EXPIRED').length;

    // ─── Participation ─────────────────────────────────────────────────────
    const accepted = await db.invitation.findMany({
      where: { status: 'ACCEPTED', respondedAt: W, acceptedUserId: { not: null } },
      select: {
        acceptedUser: { select: { participantProfile: { select: { activatedAt: true } } } },
      },
    });
    const onboarded = accepted.filter(
      (a) => a.acceptedUser?.participantProfile?.activatedAt,
    ).length;

    const eligible = await this.matching.ready(db, now);
    const ages: Record<string, number> = {};
    const states: Record<string, number> = {};
    const intents: Record<string, number> = {};
    for (const { profile, reviewDemo } of eligible.values()) {
      if (reviewDemo) continue; // the App Store review world isn't real activity
      const band = ageBand(profile.age);
      ages[band] = (ages[band] ?? 0) + 1;
      states[profile.state] = (states[profile.state] ?? 0) + 1;
      intents[profile.intention] = (intents[profile.intention] ?? 0) + 1;
    }

    // ─── Trust ─────────────────────────────────────────────────────────────
    const [verificationsStarted, activatedInWindow, recs] = await Promise.all([
      db.verificationRecord.count({ where: { startedAt: W } }),
      db.participantProfile.findMany({
        where: { activatedAt: W },
        select: {
          userId: true,
          activatedAt: true,
          user: {
            select: {
              verifications: { where: { status: 'VERIFIED' }, select: { id: true }, take: 1 },
            },
          },
        },
      }),
      db.recommendation.groupBy({
        by: ['status'],
        where: { createdAt: W },
        _count: { _all: true },
      }),
    ]);
    const verifiedActivated = activatedInWindow.filter((p) => p.user.verifications.length).length;
    const rec = (s: string) => recs.find((r) => r.status === s)?._count._all ?? 0;
    const recTotal = recs.reduce((n, r) => n + r._count._all, 0);
    // A revoked recommendation had been accepted before the author withdrew it.
    const recAccepted = rec('ACCEPTED') + rec('REVOKED');

    // ─── Introductions ─────────────────────────────────────────────────────
    const offered = await db.introductionProposal.findMany({
      where: { activatedAt: W },
      select: {
        type: true,
        status: true,
        confirmedAt: true,
        parties: { select: { userId: true } },
      },
    });
    const byType = PROPOSAL_TYPES.map((type) => {
      const rows = offered.filter((p) => p.type === type);
      return {
        type,
        label: PROPOSAL_TYPE_LABELS[type],
        offered: count(rows.length),
        mutualApproval: this.approval(rows),
      };
    });
    const offeredUsers = new Set(offered.flatMap((p) => p.parties.map((x) => x.userId)));
    const eligibleOffered = [...eligible.keys()].filter((id) => offeredUsers.has(id)).length;

    const candidates = await db.matchCandidate.findMany({
      where: { createdAt: W },
      select: { userAId: true, userBId: true },
    });
    const ids = [...new Set(candidates.flatMap((c) => [c.userAId, c.userBId]))];
    const nominatorOf = new Map(
      (
        await db.invitation.findMany({
          where: { acceptedUserId: { in: ids } },
          select: { acceptedUserId: true, nomination: { select: { nominatorId: true } } },
        })
      ).map((i) => [i.acceptedUserId!, i.nomination.nominatorId]),
    );
    const acrossNetworks = candidates.filter((c) => {
      const a = nominatorOf.get(c.userAId);
      const b = nominatorOf.get(c.userBId);
      return !a || !b || a !== b;
    }).length;

    const firstOffers = await db.introductionParty.findMany({
      where: {
        userId: { in: activatedInWindow.map((p) => p.userId) },
        proposal: { activatedAt: { not: null } },
      },
      select: { userId: true, proposal: { select: { activatedAt: true } } },
    });
    const first = new Map<string, Date>();
    for (const f of firstOffers) {
      const at = f.proposal.activatedAt!;
      const cur = first.get(f.userId!);
      if (!cur || at < cur) first.set(f.userId!, at);
    }
    const waits = activatedInWindow.flatMap((p) => {
      const at = first.get(p.userId);
      return at && p.activatedAt && at >= p.activatedAt
        ? [(at.getTime() - p.activatedAt.getTime()) / DAY]
        : [];
    });
    const medianDays = median(waits);

    // ─── Safety ────────────────────────────────────────────────────────────
    const [reports, actionsTaken, conversationsOpened, ratings] = await Promise.all([
      db.report.groupBy({ by: ['category'], where: { createdAt: W }, _count: { _all: true } }),
      db.safetyIncident.count({
        where: { createdAt: W, action: { in: ['MATCHING_RESTRICTED', 'SUSPENDED'] } },
      }),
      db.conversation.count({ where: { createdAt: W } }),
      db.feedback.groupBy({ by: ['rating'], where: { createdAt: W }, _count: { _all: true } }),
    ]);

    const report: AnalyticsReport = {
      window: { from: from.toISOString(), to: to.toISOString() },
      generatedAt: now.toISOString(),
      acquisition: {
        matchmakersRecruited: count(recruited),
        repeatMatchmakers: rate(repeat, activeMatchmakers, PILOT_HYPOTHESES.repeatMatchmakers),
        nominations: count(nominations.length),
        invitationAcceptance: rate(invAccepted, invResolved, PILOT_HYPOTHESES.invitationAcceptance),
        networkReferrals: count(referralsSent.length),
        referralAcceptance: rate(refAccepted, refResolved),
        marketingSpend: notTracked(),
        acquisitionCost: notTracked(),
      },
      participation: {
        onboardingCompletionAfterAcceptance: rate(
          onboarded,
          accepted.length,
          PILOT_HYPOTHESES.onboardingCompletionAfterAcceptance,
        ),
        activeEligibleParticipants: count(eligible.size),
        byAgeBand: suppress(ages, Object.fromEntries(AGE_BANDS.map((b) => [b, b])), min),
        byState: suppress(states, NIGERIAN_STATES, min),
        byIntention: suppress(intents, INTENTION_LABELS, min),
      },
      trust: {
        verificationsStarted: count(verificationsStarted),
        verificationCompletion: rate(verifiedActivated, activatedInWindow.length),
        recommendationsSubmitted: count(recTotal),
        recommendationAcceptance: rate(recAccepted, recAccepted + rec('DECLINED')),
      },
      introductions: {
        participantsOffered: rate(
          eligibleOffered,
          eligible.size,
          PILOT_HYPOTHESES.participantsOffered,
        ),
        platformCandidatesGenerated: count(candidates.length),
        platformCandidatesAcrossNetworks: count(acrossNetworks),
        byType,
        mutualApprovalOverall: {
          ...this.approval(offered),
          hypothesis: PILOT_HYPOTHESES.mutualApprovalOverall,
        },
        timeToFirstIntroduction: {
          status: medianDays === null ? 'NO_DATA' : 'OK',
          medianDays: medianDays === null ? null : Math.round(medianDays * 10) / 10,
          sample: waits.length,
        },
        conversationsOpened: count(conversationsOpened),
      },
      safety: {
        reports: count(reports.reduce((n, r) => n + r._count._all, 0)),
        reportsByCategory: suppress(
          Object.fromEntries(reports.map((r) => [r.category, r._count._all])),
          REPORT_CATEGORIES,
          min,
        ),
        safetyActions: count(actionsTaken),
        userFeedback: count(ratings.reduce((n, r) => n + r._count._all, 0)),
        feedbackByRating: suppress(
          Object.fromEntries(ratings.map((r) => [String(r.rating), r._count._all])),
          FEEDBACK_RATING_LABELS,
          min,
        ),
      },
    };

    await this.audit.record({
      actorType: 'ADMIN',
      actorUserId: actor.userId,
      action: 'analytics.viewed',
      targetType: 'analytics',
      metadata: { from: report.window.from, to: report.window.to },
      requestId,
    });
    return report;
  }

  /** Mutual approval among introductions that have reached an outcome (still-open ones excluded). */
  private approval(rows: { status: string; confirmedAt: Date | null }[]) {
    const yes = rows.filter((p) => p.confirmedAt).length;
    const no = rows.filter(
      (p) => !p.confirmedAt && (RESOLVED_NO as readonly string[]).includes(p.status),
    ).length;
    return rate(yes, yes + no);
  }
}
