import { HttpStatus, Injectable } from '@nestjs/common';
import type { DailyBestFitView, PersonCard } from '@alarina/shared';
import { CirclesService } from '../circles/circles.service';
import { AppError } from '../common/app-error';
import { CryptoService } from '../crypto/crypto.service';
import { MatchingService } from '../matching/matching.service';
import { PrismaService } from '../prisma/prisma.service';
import { PlusStatsService } from './plus-stats.service';
import { lagosDay, PlusService } from './plus.service';
import { blurredTeaser } from './teaser-image';

export { blurredTeaser } from './teaser-image';

/** Reasons shown with the card: plain words, a few at most, never a score. */
const MAX_REASONS = 3;
const TEASER_CACHE = 200;

const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");
const dayString = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Today's Best Fit (ADR 0065 §2.2): once per Lagos day, the one person who fits a member best
 * among everyone they could see in Discover right now (circle cards and open singles, every hard
 * rule and the audience filter already applied by Discover, nobody already answered). Kept for
 * the day so it doesn't change on every visit; if that person stops being someone they can see
 * (answered, blocked, a rule changed), nothing is shown until tomorrow, never a second pick.
 *
 * Plus members get the card. Free members get the reasons and a strongly blurred photo, never a
 * name or id. Choosing someone never changes who sees whom: it only reads Discover.
 */
@Injectable()
export class DailyBestFitService {
  private readonly teasers = new Map<string, Buffer>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly plus: PlusService,
    private readonly circles: CirclesService,
    private readonly matching: MatchingService,
    private readonly crypto: CryptoService,
    private readonly stats: PlusStatsService,
  ) {}

  async view(userId: string, now = new Date()): Promise<DailyBestFitView> {
    const day = lagosDay(now);
    const unlocked = await this.plus.has(userId, now);
    const none: DailyBestFitView = { card: null, available: false, reasons: [], unlocked, day: dayString(day) };
    // While nobody is asked to pay, free members aren't shown a Plus teaser at all.
    if (!unlocked && !this.plus.paywall) return none;
    const today = await this.current(userId, day, now, unlocked);
    if (!today) return none;
    return {
      card: unlocked ? today.card : null,
      available: true,
      reasons: today.reasons,
      unlocked,
      day: dayString(day),
    };
  }

  /**
   * A strongly blurred, tiny JPEG of today's pick's main photo, for the free card. Only ever the
   * caller's own pick for today, and only while that person is still someone they can see.
   */
  async teaser(userId: string, now = new Date()): Promise<Buffer> {
    const day = lagosDay(now);
    const row = await this.prisma.dailyBestFit.findUnique({ where: { userId_day: { userId, day } } });
    if (!row?.subjectId) throw notFound();
    const card = await this.shown(userId, row.subjectId, now);
    if (!card) throw notFound();
    const position = card.photos[0] ?? 0;
    const photo = await this.prisma.profilePhoto.findUnique({
      where: { userId_position: { userId: row.subjectId, position } },
      select: { dataEncrypted: true, updatedAt: true },
    });
    if (!photo) throw notFound();
    const key = `${row.subjectId}:${position}:${photo.updatedAt.getTime()}`;
    const cached = this.teasers.get(key);
    if (cached) return cached;
    const out = blurredTeaser(Buffer.from(this.crypto.decrypt(photo.dataEncrypted), 'base64'));
    if (this.teasers.size >= TEASER_CACHE) this.teasers.delete(this.teasers.keys().next().value!);
    this.teasers.set(key, out);
    return out;
  }

  /** Today's pick if it's still someone they can see; picks it the first time today. */
  private async current(userId: string, day: Date, now: Date, unlocked: boolean): Promise<{ card: PersonCard; reasons: string[] } | null> {
    const row = await this.prisma.dailyBestFit.findUnique({ where: { userId_day: { userId, day } } });
    if (row) {
      if (!row.subjectId) return null;
      const card = await this.shown(userId, row.subjectId, now);
      return card ? { card, reasons: row.reasons } : null;
    }
    const pick = await this.pick(userId, now);
    // Nobody fits yet: nothing is kept, so someone who fits later today can still be picked.
    if (!pick) return null;
    try {
      await this.prisma.dailyBestFit.create({ data: { userId, day, subjectId: pick.card.userId, reasons: pick.reasons } });
    } catch (e) {
      if ((e as { code?: string }).code !== 'P2002') throw e;
      // Picked at the same moment by another request: theirs stands.
      return this.current(userId, day, now, unlocked);
    }
    // A Plus member is shown this card today: it counts as one showing for "Your week".
    if (unlocked) await this.stats.recordViews([pick.card.userId], now);
    return pick;
  }

  /** The best fit among the cards Discover would show them right now. */
  private async pick(userId: string, now: Date): Promise<{ card: PersonCard; reasons: string[] } | null> {
    const cards = (await this.circles.discover(userId, undefined, now, { peek: true })).cards;
    if (!cards.length) return null;
    const ranked = await this.matching.rank(this.prisma, userId, cards.map((c) => c.userId), now);
    const top = ranked[0];
    const card = top && cards.find((c) => c.userId === top.id);
    if (!top || !card) return null;
    return { card, reasons: top.reasons.slice(0, MAX_REASONS) };
  }

  /** The person's card if Discover would still show it to them now (same rules, not answered). */
  private async shown(userId: string, subjectId: string, now: Date): Promise<PersonCard | null> {
    const cards = (await this.circles.discover(userId, undefined, now, { peek: true })).cards;
    return cards.find((c) => c.userId === subjectId) ?? null;
  }
}
