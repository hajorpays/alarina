import { Injectable } from '@nestjs/common';
import type { Db } from '../prisma/prisma.service';
import { RecommendersService } from '../recommenders/recommenders.service';
import { PlusSettingsService } from './plus-settings.service';

/**
 * Who a viewer may be shown, after every hard rule (ADR 0065): the candidates' Private Mode and
 * the viewer's own trust filters. Called by Discover (circle cards and open singles) with people
 * who already passed every hard rule; it only ever removes people, never adds or reorders.
 *
 * `circleIds`: for each candidate, the circle the card comes from (null for open singles).
 *
 * Never says why someone was left out: not that they're in Private Mode, not who vouched for
 * anyone, not which circle.
 */
@Injectable()
export class AudienceService {
  constructor(
    private readonly settings: PlusSettingsService,
    private readonly recommenders: RecommendersService,
  ) {}

  async filter(db: Db, viewerId: string, candidates: { userId: string; circleId: string | null }[], now = new Date()): Promise<Set<string>> {
    const ids = [...new Set(candidates.map((c) => c.userId))];
    if (!ids.length) return new Set();
    const settings = await this.settings.effectiveMany([viewerId, ...ids], now);
    let shown = new Set(ids);

    // ── Private Mode, of each candidate ──
    const privateIds = ids.filter((id) => settings.get(id)?.privateMode);
    if (privateIds.length) {
      const allowed = await this.privateAllowed(db, viewerId, privateIds, candidates);
      shown = new Set([...shown].filter((id) => !privateIds.includes(id) || allowed.has(id)));
    }

    // ── Trust filters, of the viewer ──
    const mine = settings.get(viewerId);
    if (mine?.onlyVerifiedId && shown.size) {
      const rows = await db.verificationRecord.findMany({
        where: { userId: { in: [...shown] }, status: 'VERIFIED', expiresAt: { gt: now } },
        select: { userId: true },
      });
      shown = new Set(rows.map((r) => r.userId));
    }
    if (mine?.onlyRecommendedTwice && shown.size) {
      const rows = await db.recommendation.groupBy({
        by: ['participantId'],
        where: { participantId: { in: [...shown] }, status: 'ACCEPTED' },
        _count: { recommenderId: true },
      });
      // (participantId, recommenderId) is unique, so the count is of distinct recommenders.
      shown = new Set(rows.filter((r) => r._count.recommenderId >= 2).map((r) => r.participantId));
    }
    if (mine?.onlyVouchedInMyCircles && shown.size) {
      shown = await this.vouchedInMyCircles(db, viewerId, [...shown]);
    }
    return shown;
  }

  /**
   * Of the candidates in Private Mode, those the viewer may still see: a card from a circle the
   * viewer is an active member or the coordinator of (never visitors, sister circles or the open
   * pool), someone who said Interested to the viewer, or someone they've matched or chatted with.
   */
  private async privateAllowed(db: Db, viewerId: string, privateIds: string[], candidates: { userId: string; circleId: string | null }[]): Promise<Set<string>> {
    const allowed = new Set<string>();
    const cardCircles = [...new Set(candidates.filter((c) => c.circleId && privateIds.includes(c.userId)).map((c) => c.circleId!))];
    const [memberships, owned, interests, chats] = await Promise.all([
      cardCircles.length ? db.circleMember.findMany({ where: { userId: viewerId, status: 'ACTIVE', circleId: { in: cardCircles } }, select: { circleId: true } }) : [],
      cardCircles.length ? db.circle.findMany({ where: { ownerId: viewerId, id: { in: cardCircles } }, select: { id: true } }) : [],
      db.interest.findMany({ where: { fromId: { in: privateIds }, toId: viewerId, status: { in: ['PENDING', 'ACCEPTED'] } }, select: { fromId: true } }),
      db.conversationMember.findMany({
        where: { userId: { in: privateIds }, conversation: { members: { some: { userId: viewerId } } } },
        select: { userId: true },
      }),
    ]);
    const myCircles = new Set([...memberships.map((m) => m.circleId), ...owned.map((c) => c.id)]);
    for (const c of candidates) if (c.circleId && myCircles.has(c.circleId) && privateIds.includes(c.userId)) allowed.add(c.userId);
    for (const i of interests) allowed.add(i.fromId);
    for (const m of chats) allowed.add(m.userId);
    return allowed;
  }

  /**
   * Of `ids`, those vouched for (ADR 0064: a place in their circle, or an accepted recommendation,
   * from an approved recommender when approval is on) by someone who is an active member or the
   * coordinator of a circle the viewer is in or runs.
   */
  private async vouchedInMyCircles(db: Db, viewerId: string, ids: string[]): Promise<Set<string>> {
    const [memberOf, runs] = await Promise.all([
      db.circleMember.findMany({ where: { userId: viewerId, status: 'ACTIVE' }, select: { circleId: true } }),
      db.circle.findMany({ where: { ownerId: viewerId }, select: { id: true } }),
    ]);
    const circleIds = [...new Set([...memberOf.map((m) => m.circleId), ...runs.map((c) => c.id)])];
    if (!circleIds.length) return new Set();
    const [members, circles] = await Promise.all([
      db.circleMember.findMany({ where: { circleId: { in: circleIds }, status: 'ACTIVE' }, select: { userId: true } }),
      db.circle.findMany({ where: { id: { in: circleIds } }, select: { ownerId: true } }),
    ]);
    const people = [...new Set([...members.map((m) => m.userId), ...circles.map((c) => c.ownerId)])].filter((id) => id !== viewerId);
    if (!people.length) return new Set();
    const by = this.recommenders.vouchingFilter();
    const [places, recs] = await Promise.all([
      db.circleMember.findMany({
        where: { userId: { in: ids }, status: 'ACTIVE', circle: { ownerId: { in: people }, ...(by ? { owner: by } : {}) } },
        select: { userId: true },
      }),
      db.recommendation.findMany({
        where: { participantId: { in: ids }, status: 'ACCEPTED', recommenderId: { in: people }, ...(by ? { recommender: by } : {}) },
        select: { participantId: true },
      }),
    ]);
    return new Set([...places.map((p) => p.userId), ...recs.map((r) => r.participantId)]);
  }
}
