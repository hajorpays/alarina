import { HttpStatus, Injectable } from '@nestjs/common';
import jpeg from 'jpeg-js';
import type { DailyBestFitView, PersonCard } from '@alarina/shared';
import { CirclesService } from '../circles/circles.service';
import { AppError } from '../common/app-error';
import { CryptoService } from '../crypto/crypto.service';
import { MatchingService } from '../matching/matching.service';
import { PrismaService } from '../prisma/prisma.service';
import { PlusStatsService } from './plus-stats.service';
import { lagosDay, PlusService } from './plus.service';

/** Reasons shown with the card: plain words, a few at most, never a score. */
const MAX_REASONS = 3;
/** The teaser is made from a picture this many pixels wide, so nobody can be recognised. */
const TEASER_SOURCE_WIDTH = 10;
/** …then smoothly enlarged to this width so it reads as a soft blur, not as pixels. */
const TEASER_WIDTH = 60;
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

/**
 * Shrinks a photo to a few pixels (area average) and enlarges it again smoothly: colour and
 * light survive, a face does not. Exported for tests.
 */
export function blurredTeaser(source: Buffer): Buffer {
  let img: { width: number; height: number; data: Uint8Array };
  try {
    img = jpeg.decode(source, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 256 });
  } catch {
    // A photo this decoder can't read: a soft neutral tone instead, never the photo itself.
    img = { width: 4, height: 5, data: new Uint8Array(4 * 5 * 4).fill(150) };
  }
  const sw = TEASER_SOURCE_WIDTH;
  const sh = Math.max(1, Math.round((img.height / img.width) * sw));
  const small = new Float32Array(sw * sh * 3);
  for (let y = 0; y < sh; y++) {
    const y0 = Math.floor((y * img.height) / sh);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * img.height) / sh));
    for (let x = 0; x < sw; x++) {
      const x0 = Math.floor((x * img.width) / sw);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * img.width) / sw));
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      // Every other pixel is plenty for an average.
      for (let yy = y0; yy < y1; yy += 2) {
        for (let xx = x0; xx < x1; xx += 2) {
          const i = (yy * img.width + xx) * 4;
          r += img.data[i]!;
          g += img.data[i + 1]!;
          b += img.data[i + 2]!;
          n++;
        }
      }
      const o = (y * sw + x) * 3;
      small[o] = r / n;
      small[o + 1] = g / n;
      small[o + 2] = b / n;
    }
  }
  const w = TEASER_WIDTH;
  const h = Math.max(1, Math.round((sh / sw) * w));
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(sh - 1, Math.max(0, ((y + 0.5) * sh) / h - 0.5));
    const ya = Math.floor(fy);
    const yb = Math.min(sh - 1, ya + 1);
    const ty = fy - ya;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(sw - 1, Math.max(0, ((x + 0.5) * sw) / w - 0.5));
      const xa = Math.floor(fx);
      const xb = Math.min(sw - 1, xa + 1);
      const tx = fx - xa;
      for (let ch = 0; ch < 3; ch++) {
        const p = (yy: number, xx: number) => small[(yy * sw + xx) * 3 + ch]!;
        const top = p(ya, xa) * (1 - tx) + p(ya, xb) * tx;
        const bottom = p(yb, xa) * (1 - tx) + p(yb, xb) * tx;
        out[(y * w + x) * 4 + ch] = Math.round(top * (1 - ty) + bottom * ty);
      }
      out[(y * w + x) * 4 + 3] = 255;
    }
  }
  return Buffer.from(jpeg.encode({ data: out, width: w, height: h }, 70).data);
}
