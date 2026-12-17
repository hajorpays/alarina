import { Inject, Injectable } from '@nestjs/common';
import { ADMIN_ROLES } from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { PlusService } from './plus.service';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** A friendship made this soon after someone joined came from the link that brought them in. */
const JOIN_WINDOW_MS = 48 * HOUR;
/** "Set up for 7 days": the relationship status they gave in setup is a week old. */
const SET_UP_FOR_MS = 7 * DAY;
/** Friends set up longer ago than this are no longer looked at. */
const LOOK_BACK_MS = 180 * DAY;

/** Monday in Lagos (UTC+1, no DST): the one day rewards go out. */
export function isLagosMonday(now: Date): boolean {
  return new Date(now.getTime() + HOUR).getUTCDay() === 1;
}

/**
 * Bring a friend, both get a few days of Plus (ADR 0066).
 *
 * Nothing new is recorded at sign-up. Whoever someone became friends with within 48 hours of
 * joining (an invite link, a circle link or a friend code) brought them in; the earliest such
 * friend, who joined before them, is the referrer. Once the friend has been set up for 7 days,
 * both get `referralDays` of Plus. Rewards go out only on Mondays (Lagos), in one batch, with no
 * name attached, so the timing never points to one person or says whether they are single.
 * Vouching earns nothing. Only while the paywall is on: before that, the friends wait, and are
 * rewarded on the first Monday after it's switched on.
 */
@Injectable()
export class ReferralsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plus: PlusService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Days each side gets, or 0 when referrals aren't on (the app shows the offer only above 0). */
  get rewardDays(): number {
    const c = this.config.plus;
    return c.referrals && c.paywall && !c.forEveryone ? c.referralDays : 0;
  }

  /** The weekly batch. Safe to run often: it does nothing except on Mondays, and each reward once. */
  async sweep(now = new Date()): Promise<number> {
    const days = this.rewardDays;
    if (!days || !isLagosMonday(now)) return 0;
    const friends = await this.prisma.user.findMany({
      where: {
        ...this.realMember(),
        relationshipStatusAt: { lte: new Date(now.getTime() - SET_UP_FOR_MS), gt: new Date(now.getTime() - LOOK_BACK_MS) },
      },
      select: { id: true, createdAt: true },
    });
    let given = 0;
    for (const f of friends) {
      const inRef = `referral:in:${f.id}`;
      if (await this.prisma.entitlement.findUnique({ where: { externalRef: inRef }, select: { id: true } })) continue;
      const referrerId = await this.referrerOf(f.id, f.createdAt);
      if (!referrerId) continue;
      await this.give(f.id, inRef, days, now);
      given++;
      // The friend always gets theirs; the referrer only up to the yearly limit.
      const thisYear = await this.prisma.entitlement.count({
        where: { userId: referrerId, source: 'REFERRAL', externalRef: { startsWith: `referral:out:${referrerId}:` }, createdAt: { gt: new Date(now.getTime() - 365 * DAY) } },
      });
      if (thisYear < this.config.plus.referralsPerYear) {
        await this.give(referrerId, `referral:out:${referrerId}:${f.id}`, days, now);
        given++;
      }
    }
    return given;
  }

  /** Active, real (not the review world, not a hosted profile), named members who aren't staff. */
  private realMember() {
    return {
      status: 'ACTIVE' as const,
      reviewDemo: false,
      hostedAt: null,
      preferredName: { not: null },
      roles: { none: { role: { in: [...ADMIN_ROLES] } } },
    };
  }

  /** The earliest friend made within 48 hours of joining who had joined before them. */
  private async referrerOf(userId: string, joinedAt: Date): Promise<string | null> {
    const rows = await this.prisma.friendship.findMany({
      where: {
        status: 'ACCEPTED',
        acceptedAt: { lte: new Date(joinedAt.getTime() + JOIN_WINDOW_MS) },
        OR: [{ lowId: userId }, { highId: userId }],
      },
      orderBy: { acceptedAt: 'asc' },
      select: { lowId: true, highId: true },
    });
    for (const r of rows) {
      const otherId = r.lowId === userId ? r.highId : r.lowId;
      const ok = await this.prisma.user.count({ where: { id: otherId, createdAt: { lt: joinedAt }, ...this.realMember() } });
      if (ok) return otherId;
    }
    return null;
  }

  /** Added after any Plus they already have, so a reward is never swallowed by a paid period. */
  private async give(userId: string, externalRef: string, days: number, now: Date): Promise<void> {
    const startsAt = await this.plus.currentEnd(userId, now);
    await this.plus.grant({ userId, source: 'REFERRAL', plan: null, startsAt, endsAt: new Date(startsAt.getTime() + days * DAY), externalRef });
  }
}
