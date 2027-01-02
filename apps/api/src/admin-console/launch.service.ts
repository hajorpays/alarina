import { Inject, Injectable } from '@nestjs/common';
import {
  checkEligibility,
  CIRCLE_GOAL,
  MIN_CELL_SIZE,
  NIGERIAN_STATES,
  OPENING_GOALS,
  suppress,
  type AdminLaunchView,
  type Breakdown,
} from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { MatchingService } from '../matching/matching.service';
import { LaunchService } from '../operations/launch.service';
import { PrismaService } from '../prisma/prisma.service';
import { RecommendersService } from '../recommenders/recommenders.service';

const GENDERS = { WOMAN: 'Women', MAN: 'Men' };
const SHORT_LIST = 50;

const cell = (b: Breakdown, key: string) => b.cells.find((c) => c.key === key)?.count ?? null;

/**
 * The launch page (ADR 0083): is there enough here to open to everyone? Counts only. Gender is
 * decrypted in-process to add up, never returned per person, and small groups are hidden (ADR 0018).
 */
@Injectable()
export class AdminLaunchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly matching: MatchingService,
    private readonly recommenders: RecommendersService,
    private readonly launch: LaunchService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async view(adminId: string, requestId?: string, now = new Date()): Promise<AdminLaunchView> {
    const by = this.recommenders.vouchingFilter();
    const vouched = await this.prisma.user.findMany({
      where: {
        reviewDemo: false,
        hostedAt: null,
        participantProfile: { status: 'ACTIVE', photos: { some: {} } },
        OR: [
          { circleMemberships: { some: { status: 'ACTIVE', ...(by ? { circle: { owner: by } } : {}) } } },
          { recommendationsGot: { some: { status: 'ACCEPTED', ...(by ? { recommender: by } : {}) } } },
        ],
      },
      select: { id: true },
    });
    const ready = vouched.length ? [...(await this.matching.ready(this.prisma, now, vouched.map((u) => u.id))).values()] : [];

    const gender: Record<string, number> = {};
    const state: Record<string, number> = {};
    for (const r of ready) {
      gender[r.profile.gender] = (gender[r.profile.gender] ?? 0) + 1;
      state[r.profile.state] = (state[r.profile.state] ?? 0) + 1;
    }
    const byGender = suppress(gender, GENDERS);
    const byState = suppress(state, NIGERIAN_STATES);

    // Who would have enough people to see on opening day: the open pool's own rules, both ways.
    const pool = ready.filter((r) => r.discoverable);
    const pairings = this.config.participation.allowedPairings;
    const enough = pool.filter((a) => {
      let fits = 0;
      for (const b of pool) {
        if (a !== b && checkEligibility(a.profile, b.profile, pairings).length === 0 && ++fits >= OPENING_GOALS.fitsEach) return true;
      }
      return false;
    }).length;

    const lagos = cell(byState, 'LAGOS');
    const women = cell(byGender, 'WOMAN');
    const men = cell(byGender, 'MAN');
    const share = women !== null && men !== null && women + men > 0 ? Math.max(women, men) / (women + men) : null;
    const fits = pool.length >= MIN_CELL_SIZE ? enough / pool.length : null;
    const pct = (n: number | null) => (n === null ? null : Math.round(n * 100));

    const real = { owner: { reviewDemo: false, deletedAt: null } };
    const [circles, recommendersWaiting, flag] = await Promise.all([
      this.prisma.circle.findMany({
        where: real,
        select: {
          id: true,
          name: true,
          createdAt: true,
          owner: { select: { recommenderApproval: { select: { status: true } } } },
          _count: { select: { members: { where: { status: 'ACTIVE' } } } },
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.recommenderApproval.count({ where: { status: 'PENDING' } }),
      this.launch.state(),
    ]);
    const short = circles.filter((c) => c._count.members < CIRCLE_GOAL);
    await this.audit.record({ actorType: 'ADMIN', actorUserId: adminId, action: 'admin.launch_viewed', requestId });
    return {
      ...flag,
      vouchedSingles: ready.length,
      openOnDay: pool.length,
      byGender,
      byState: { ...byState, cells: byState.cells.filter((c) => c.count !== 0) },
      goals: [
        { key: 'LAGOS', value: lagos, target: OPENING_GOALS.lagosSingles, met: (lagos ?? 0) >= OPENING_GOALS.lagosSingles },
        { key: 'BALANCE', value: pct(share), target: OPENING_GOALS.maxGenderShare * 100, met: share !== null && share <= OPENING_GOALS.maxGenderShare },
        { key: 'FITS', value: pct(fits), target: OPENING_GOALS.fitsShare * 100, met: fits !== null && fits >= OPENING_GOALS.fitsShare },
      ],
      circles: {
        total: circles.length,
        atGoal: circles.length - short.length,
        // Nearest to the goal first: one more friend does the most there.
        short: short
          .sort((a, b) => b._count.members - a._count.members)
          .slice(0, SHORT_LIST)
          .map((c) => ({
            id: c.id,
            name: c.name,
            members: c._count.members,
            createdAt: c.createdAt.toISOString(),
            awaitingApproval: !!by && c.owner.recommenderApproval?.status === 'PENDING',
          })),
      },
      recommendersWaiting,
    };
  }
}
