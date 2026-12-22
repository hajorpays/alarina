import { Inject, Injectable } from '@nestjs/common';
import { LOVE_QUESTION_ORDER, type IdentityBadge, type IdentityLevel, type IdentityProgress, type IdentityView, type LoveAnswers } from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';

const HOUR = 3_600_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const p = (have: number, need: number): IdentityProgress => ({ have: Math.min(have, need), need });

/**
 * Levels and badges (ADR 0072), from the member's own actions only: whom they vouched for (a place
 * in a circle they run, or a recommendation the friend accepted), introductions they sent, friends
 * they brought in, when they joined, and who vouched for them. Never anyone else's outcome (a match,
 * a reply, a decline), so a level never tells a matchmaker what happened between two people.
 */
@Injectable()
export class IdentityService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async view(userId: string): Promise<IdentityView> {
    const me = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { createdAt: true, relationshipStatus: true, recommenderApproval: { select: { status: true } } },
    });
    const [vouched, introduced, largestCircle, broughtIn, vouchedForMe] = await Promise.all([
      this.vouched(userId),
      this.prisma.introductionFacilitator.count({ where: { userId, role: 'INITIATOR' } }),
      this.largestCircle(userId),
      this.broughtIn(userId, me.createdAt),
      this.vouchedForMe(userId),
    ]);

    const levels: IdentityLevel[] = [
      { key: 'ALARINA', title: 'Alárinà', line: 'Vouched for your first friend', earned: vouched >= 1, progress: [p(vouched, 1)] },
      { key: 'TRUSTED_ALARINA', title: 'Trusted Alárinà', line: 'Vouched for 5 friends', earned: vouched >= 5, progress: [p(vouched, 5)] },
      { key: 'CIRCLE_BUILDER', title: 'Circle Builder', line: 'A circle of 10 singles you know', earned: largestCircle >= 10, progress: [p(largestCircle, 10)] },
      { key: 'MASTER_ALARINA', title: 'Master Alárinà', line: 'Vouched for 10 friends and introduced 5 pairs', earned: vouched >= 10 && introduced >= 5, progress: [p(vouched, 10), p(introduced, 5)] },
    ];
    const earned = levels.filter((l) => l.earned);
    const single = me.relationshipStatus === 'SINGLE';
    const badges: IdentityBadge[] = [
      { key: 'FOUNDING_MEMBER', title: 'Founding member', line: 'Here from the very start', earned: me.createdAt < this.config.plus.foundingMemberUntil, progress: null },
      { key: 'BROUGHT_FRIENDS', title: 'Brought 3 friends in', line: 'Friends who joined through you', earned: broughtIn >= 3, progress: p(broughtIn, 3) },
    ];
    if (single) badges.splice(1, 0, { key: 'VOUCHED_FOR', title: 'Vouched for by 3 friends', line: 'Friends who stand behind you', earned: vouchedForMe >= 3, progress: p(vouchedForMe, 3) });

    return {
      matchmaker: {
        show: vouched > 0 || me.recommenderApproval?.status === 'APPROVED',
        level: earned[earned.length - 1] ?? null,
        levels,
        vouched,
        introduced,
        largestCircle,
      },
      badges,
      since: `${MONTHS[me.createdAt.getUTCMonth()]} ${me.createdAt.getUTCFullYear()}`,
    };
  }

  async loveProfile(userId: string): Promise<LoveAnswers> {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { loveProfile: true } });
    return pick(u.loveProfile);
  }

  /** Replaces the answers (the DTO has already checked each one). */
  async saveLoveProfile(userId: string, answers: LoveAnswers): Promise<LoveAnswers> {
    const clean = pick(answers);
    await this.prisma.user.update({ where: { id: userId }, data: { loveProfile: clean } });
    return clean;
  }

  /** Distinct people you vouched for: in a circle you run, or a recommendation they accepted. */
  private async vouched(userId: string): Promise<number> {
    const [members, recs] = await Promise.all([
      this.prisma.circleMember.findMany({ where: { status: 'ACTIVE', vouch: { not: null }, circle: { ownerId: userId }, userId: { not: userId } }, select: { userId: true } }),
      this.prisma.recommendation.findMany({ where: { recommenderId: userId, status: 'ACCEPTED' }, select: { participantId: true } }),
    ]);
    return new Set([...members.map((m) => m.userId), ...recs.map((r) => r.participantId)]).size;
  }

  private async largestCircle(userId: string): Promise<number> {
    const rows = await this.prisma.circleMember.groupBy({ by: ['circleId'], where: { status: 'ACTIVE', circle: { ownerId: userId } }, _count: { _all: true } });
    return rows.reduce((m, r) => Math.max(m, r._count._all), 0);
  }

  /** Friends who joined after you and became your friend within 48 hours of joining (ADR 0066's rule). */
  private async broughtIn(userId: string, joinedAt: Date): Promise<number> {
    const rows = await this.prisma.friendship.findMany({
      where: { status: 'ACCEPTED', OR: [{ lowId: userId }, { highId: userId }] },
      select: { lowId: true, highId: true, acceptedAt: true },
    });
    const others = rows.map((r) => ({ id: r.lowId === userId ? r.highId : r.lowId, at: r.acceptedAt }));
    if (!others.length) return 0;
    const users = await this.prisma.user.findMany({ where: { id: { in: others.map((o) => o.id) }, createdAt: { gt: joinedAt }, reviewDemo: false, hostedAt: null }, select: { id: true, createdAt: true } });
    const joined = new Map(users.map((u) => [u.id, u.createdAt]));
    return others.filter((o) => {
      const j = joined.get(o.id);
      return !!j && !!o.at && o.at.getTime() <= j.getTime() + 48 * HOUR;
    }).length;
  }

  /** Distinct people who vouched for you: coordinators of circles you're in, and recommendations you accepted. */
  private async vouchedForMe(userId: string): Promise<number> {
    const [memberships, recs] = await Promise.all([
      this.prisma.circleMember.findMany({ where: { userId, status: 'ACTIVE', vouch: { not: null } }, select: { circle: { select: { ownerId: true } } } }),
      this.prisma.recommendation.findMany({ where: { participantId: userId, status: 'ACCEPTED' }, select: { recommenderId: true } }),
    ]);
    return new Set([...memberships.map((m) => m.circle.ownerId), ...recs.map((r) => r.recommenderId)].filter((id) => id !== userId)).size;
  }
}

/** Only the known questions, as strings: nothing else is ever kept. */
function pick(raw: unknown): LoveAnswers {
  const out: Record<string, string> = {};
  if (raw && typeof raw === 'object') for (const k of LOVE_QUESTION_ORDER) { const v = (raw as Record<string, unknown>)[k]; if (typeof v === 'string') out[k] = v; }
  return out;
}
