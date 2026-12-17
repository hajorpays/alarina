import { Injectable, Logger } from '@nestjs/common';
import type { WeekNumbers } from '@alarina/shared';
import { PrismaService } from '../prisma/prisma.service';
import { lagosDay, PlusService } from './plus.service';

const DAY = 86_400_000;
/** "Your week": today and the six Lagos days before it. */
const WEEK_DAYS = 7;
/** Any count under this reads as "a few" (null), as in ADR 0018's small-number suppression. */
const SMALL = 5;
/** Daily view counts are kept this long, then deleted by maintenance. */
export const CARD_VIEW_RETENTION_DAYS = 35;

const dayString = (d: Date) => d.toISOString().slice(0, 10);
const suppress = (n: number) => (n < SMALL ? null : n);

/**
 * Counts for "Your week in numbers" (ADR 0065 §2.8): how often someone's card was shown in
 * Discover, per Lagos day. Counts only, never who saw it.
 */
@Injectable()
export class PlusStatsService {
  private readonly logger = new Logger(PlusStatsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly plus: PlusService,
  ) {}

  /** Called by Discover with the people whose cards it is about to show. Never throws into Discover. */
  async recordViews(userIds: string[], now = new Date()): Promise<void> {
    const ids = [...new Set(userIds)];
    if (!ids.length) return;
    try {
      // One statement for the whole page of cards.
      await this.prisma.$executeRaw`
        INSERT INTO card_view_days (user_id, day, views)
        SELECT u::uuid, ${dayString(lagosDay(now))}::date, 1 FROM unnest(${ids}::text[]) AS u
        ON CONFLICT (user_id, day) DO UPDATE SET views = card_view_days.views + 1`;
    } catch (e) {
      // A person deleted mid-request, or the database busy: a missed count, never a failed Discover.
      this.logger.warn({ err: e instanceof Error ? e.name : 'error' }, 'Card views not recorded');
    }
  }

  /** The member's own week: card showings, Interested received, what got the most likes. */
  async week(userId: string, now = new Date()): Promise<WeekNumbers> {
    await this.plus.require(userId, 'WEEK_NUMBERS', now);
    const to = lagosDay(now);
    const from = new Date(to.getTime() - (WEEK_DAYS - 1) * DAY);
    // Midnight in Lagos (UTC+1) at the start of the first day.
    const since = new Date(from.getTime() - 3_600_000);
    const notPassed = { toId: userId, createdAt: { gte: since }, status: { not: 'PASSED' as const } };
    const [views, interested, liked] = await Promise.all([
      this.prisma.cardViewDay.aggregate({ where: { userId, day: { gte: from, lte: to } }, _sum: { views: true } }),
      // A "Not now" (PASSED) is never an Interested, and is never counted or shown.
      this.prisma.interest.count({ where: notPassed }),
      this.prisma.interest.groupBy({
        by: ['likedTarget'],
        where: { ...notPassed, likedTarget: { not: null } },
        _count: { _all: true },
        orderBy: [{ _count: { likedTarget: 'desc' } }, { likedTarget: 'asc' }],
        take: 1,
      }),
    ]);
    return {
      views: suppress(views._sum.views ?? 0),
      interested: suppress(interested),
      topLiked: liked[0]?.likedTarget ?? null,
      from: dayString(from),
      to: dayString(to),
    };
  }

  /** Retention: daily view counts and past days' best fits. Returns how many rows went. */
  async purge(now = new Date()): Promise<number> {
    const cutoff = new Date(lagosDay(now).getTime() - CARD_VIEW_RETENTION_DAYS * DAY);
    const [views, fits] = await Promise.all([
      this.prisma.cardViewDay.deleteMany({ where: { day: { lt: cutoff } } }),
      // A best fit only matters on its own day; a week is kept for support questions.
      this.prisma.dailyBestFit.deleteMany({ where: { day: { lt: new Date(lagosDay(now).getTime() - WEEK_DAYS * DAY) } } }),
    ]);
    return views.count + fits.count;
  }
}
