import { HttpStatus, Injectable } from '@nestjs/common';
import { PASS_LINK_OPEN_DAYS, PASS_OFFER_DAYS, PASS_OFFER_OPEN_DAYS, type CircleLinkClaim, type CircleLinkView, type MyCircleView, type PassLinkClaim, type PassLinkView } from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { CryptoService } from '../crypto/crypto.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RecommendersService } from '../recommenders/recommenders.service';
import { PrismaService } from '../prisma/prisma.service';
import { befriend, sameWorld } from '../friends/friends.service';
import { CirclesService } from './circles.service';

const DAY = 86_400_000;
/** A link works for this long, then a fresh one is made the next time it's shared. */
const LINK_DAYS = 30;
/** A link that has been forwarded around: it stops letting new people in. */
const MAX_USES = 50;
/** Someone who said no, or was removed, isn't let back in by a link soon after. */
const REJOIN_AFTER_DAYS = 90;

const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");
const LINK_NOT_VALID = () =>
  new AppError(HttpStatus.NOT_FOUND, 'INVITATION_NOT_FOUND', "This link isn't working any more. Ask your friend for a new one.");

/**
 * Shareable circle links (ADR 0041, 0056). Opening one makes you friends with whoever shared it
 * (friends first), and the circle invite then waits for your own yes. A coordinator's invite puts
 * you in once you say yes; a member's goes to the coordinator, who decides. The usual rules still
 * apply: singles only, with a finished profile, and the circle's own requirements.
 *
 * Every refusal (removed, said no lately, blocked, link used up) gets the same answer as a dead
 * link, so a link never reveals anything about the circle's members or decisions.
 */
@Injectable()
export class CircleLinksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly circles: CirclesService,
    private readonly recommenders: RecommendersService,
  ) {}

  /**
   * A link for this circle, from the coordinator or a member. Made fresh each time you share, so
   * links already sent keep working until they expire or you stop them all.
   */
  async create(userId: string, circleId: string, requestId?: string): Promise<CircleLinkView> {
    const role = await this.roleIn(userId, circleId);
    // ADR 0064: a coordinator's link lets people in, so it's for approved recommenders.
    if (role === 'COORDINATOR') await this.recommenders.assertCanVouch(this.prisma, userId);
    const token = this.crypto.randomToken();
    const now = new Date();
    const link = await this.prisma.$transaction(async (tx) => {
      const row = await tx.circleLink.create({
        data: { circleId, createdById: userId, tokenHash: this.crypto.sha256(token), expiresAt: new Date(now.getTime() + LINK_DAYS * DAY) },
      });
      await this.audit.record({ actorType: 'USER', actorUserId: userId, action: 'circle.link_created', targetType: 'circle', targetId: circleId, requestId }, tx);
      return row;
    });
    return { token, expiresAt: link.expiresAt.toISOString(), coordinator: role === 'COORDINATOR' };
  }

  /** Stop every link you've shared for this circle. Anyone already in stays in. */
  async revoke(userId: string, circleId: string, requestId?: string): Promise<void> {
    await this.roleIn(userId, circleId);
    await this.prisma.$transaction(async (tx) => {
      await tx.circleLink.updateMany({ where: { circleId, createdById: userId, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit.record({ actorType: 'USER', actorUserId: userId, action: 'circle.link_revoked', targetType: 'circle', targetId: circleId, requestId }, tx);
    });
  }

  /**
   * Someone signed in opened a link. They become friends with the person who shared it, and the
   * circle invite waits in their Circles inbox until they say yes (ADR 0056).
   */
  async claim(userId: string, token: string, requestId?: string): Promise<CircleLinkClaim> {
    const now = new Date();
    const link = await this.prisma.circleLink.findUnique({
      where: { tokenHash: this.crypto.sha256(token) },
      include: { circle: { select: { id: true, ownerId: true } } },
    });
    if (!link || link.revokedAt || link.expiresAt <= now) throw LINK_NOT_VALID();
    const { circle } = link;
    if (circle.ownerId === userId) return { circleId: circle.id, status: 'JOINED' };

    const existing = await this.prisma.circleMember.findUnique({ where: { circleId_userId: { circleId: circle.id, userId } } });
    if (existing?.status === 'ACTIVE') return { circleId: circle.id, status: 'JOINED' };
    if (existing?.status === 'REQUESTED') return { circleId: circle.id, status: 'ASKED' };
    // A coordinator's "Not now" looks like a request still waiting (ADR 0033).
    if (existing?.status === 'DECLINED' && existing.quietDecline && this.recent(existing.decidedAt, now)) return { circleId: circle.id, status: 'ASKED' };

    const fromCoordinator = link.createdById === circle.ownerId;
    const invited = await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `circle-member:${circle.id}:${userId}`);
      // A member's link stops working once they've left the circle.
      if (!fromCoordinator) {
        const sharer = await tx.circleMember.count({ where: { circleId: circle.id, userId: link.createdById, status: 'ACTIVE' } });
        if (!sharer) throw LINK_NOT_VALID();
      }
      const blocked = await tx.block.count({
        where: {
          OR: [
            { blockerId: userId, blockedId: { in: [circle.ownerId, link.createdById] } },
            { blockerId: { in: [circle.ownerId, link.createdById] }, blockedId: userId },
          ],
        },
      });
      if (blocked || !(await sameWorld(tx, userId, circle.ownerId))) throw LINK_NOT_VALID();
      // Friends first (ADR 0056): they chose to open a link a friend sent them.
      await befriend(tx, link.createdById, userId, now);
      const row = await tx.circleMember.findUnique({ where: { circleId_userId: { circleId: circle.id, userId } } });
      if (row?.status === 'INVITED') return row;
      if (row && (row.status === 'REMOVED' || (row.status === 'DECLINED' && this.recent(row.decidedAt, now)))) throw LINK_NOT_VALID();
      const { count } = await tx.circleLink.updateMany({ where: { id: link.id, revokedAt: null, uses: { lt: MAX_USES } }, data: { uses: { increment: 1 } } });
      if (!count) throw LINK_NOT_VALID();
      // The coordinator's own link carries their vouch, so saying yes puts you straight in.
      // A member's doesn't: your yes goes to the coordinator, who decides.
      const data = {
        status: 'INVITED' as const,
        quietDecline: false,
        vouch: fromCoordinator ? ('KNOWN_PERSONALLY' as const) : null,
        broughtById: fromCoordinator ? null : link.createdById,
        invitedAt: now,
        decidedAt: null,
        joinedAt: null,
      };
      const saved = row
        ? await tx.circleMember.update({ where: { id: row.id }, data })
        : await tx.circleMember.create({ data: { circleId: circle.id, userId, ...data } });
      await this.audit.record({ actorType: 'USER', actorUserId: userId, action: 'circle.link_opened', targetType: 'circle_member', targetId: saved.id, requestId }, tx);
      return saved;
    });

    // The invite waits for their own yes, on the circle's page or in their Circles inbox.
    await this.prisma.$transaction((tx) => this.notifications.record(tx, [userId], 'CIRCLE_UPDATE', invited.id));
    return { circleId: circle.id, status: 'INVITED' };
  }

  // ─── Pass links (ADR 0049) ────────────────────────────────────────────────

  /**
   * A one-use link for a friend not on MyAlárinà yet. Whoever opens it first (signed in) becomes the
   * coordinator's friend and gets the pass offer; it then starts on their yes.
   */
  async createPassLink(ownerId: string, circleId: string, days: number, requestId?: string): Promise<PassLinkView> {
    if (!(PASS_OFFER_DAYS as readonly number[]).includes(days)) throw new AppError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Choose 1, 3 or 7 days.');
    const circle = await this.prisma.circle.findFirst({ where: { id: circleId, ownerId }, select: { id: true } });
    if (!circle) throw notFound();
    const token = this.crypto.randomToken();
    const now = new Date();
    const link = await this.prisma.$transaction(async (tx) => {
      const row = await tx.circlePassLink.create({
        data: { circleId, days, tokenHash: this.crypto.sha256(token), expiresAt: new Date(now.getTime() + PASS_LINK_OPEN_DAYS * DAY) },
      });
      await this.audit.record({ actorType: 'USER', actorUserId: ownerId, action: 'circle.pass_link_created', targetType: 'circle', targetId: circleId, requestId, metadata: { days } }, tx);
      return row;
    });
    return { token, expiresAt: link.expiresAt.toISOString() };
  }

  /** Stop a pass link nobody has opened yet. */
  async revokePassLink(ownerId: string, linkId: string, requestId?: string): Promise<MyCircleView> {
    const circleId = await this.prisma.$transaction(async (tx) => {
      const link = await tx.circlePassLink.findFirst({ where: { id: linkId, usedAt: null, revokedAt: null, circle: { ownerId } } });
      if (!link) throw notFound();
      await tx.circlePassLink.update({ where: { id: link.id }, data: { revokedAt: new Date() } });
      await this.audit.record({ actorType: 'USER', actorUserId: ownerId, action: 'circle.pass_link_revoked', targetType: 'circle', targetId: link.circleId, requestId }, tx);
      return link.circleId;
    });
    return (await this.circles.mine(ownerId, circleId))!;
  }

  /**
   * Someone signed in opened a pass link. Opening it is their yes: the pass starts now if they're a
   * single who's set up, or waits in their Circles inbox until they are. The coordinator sees
   * "Offered" whatever happens, so the link never reveals who is single.
   */
  async claimPassLink(userId: string, token: string, requestId?: string): Promise<PassLinkClaim> {
    const now = new Date();
    const link = await this.prisma.circlePassLink.findUnique({
      where: { tokenHash: this.crypto.sha256(token) },
      include: { circle: { select: { id: true, ownerId: true, owner: { select: { preferredName: true } } } } },
    });
    if (!link || link.revokedAt || link.expiresAt <= now) throw LINK_NOT_VALID();
    // One use: once someone has opened it, it works only for them.
    if (link.usedById && link.usedById !== userId) throw LINK_NOT_VALID();
    const { circle } = link;
    if (circle.ownerId === userId) throw LINK_NOT_VALID();
    const blocked = await this.prisma.block.count({
      where: { OR: [{ blockerId: userId, blockedId: circle.ownerId }, { blockerId: circle.ownerId, blockedId: userId }] },
    });
    if (blocked) throw LINK_NOT_VALID();
    const base = { circleId: circle.id, ownerName: circle.owner.preferredName ?? 'Your friend', days: link.days };

    const offerId = await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `pass-link:${link.id}`);
      if (!link.usedById) {
        const { count } = await tx.circlePassLink.updateMany({ where: { id: link.id, usedAt: null, revokedAt: null }, data: { usedAt: now, usedById: userId } });
        if (!count) throw LINK_NOT_VALID();
        await this.audit.record({ actorType: 'USER', actorUserId: userId, action: 'circle.pass_link_opened', targetType: 'circle', targetId: circle.id, requestId }, tx);
      }
      // They were sent the link by the coordinator and chose to open it: they're friends.
      if (!(await sameWorld(tx, userId, circle.ownerId))) throw LINK_NOT_VALID();
      const [lowId, highId] = [userId, circle.ownerId].sort();
      await tx.friendship.upsert({
        where: { lowId_highId: { lowId: lowId!, highId: highId! } },
        create: { lowId: lowId!, highId: highId!, askedById: circle.ownerId, source: 'INVITE', status: 'ACCEPTED', acceptedAt: now },
        update: { status: 'ACCEPTED', acceptedAt: now },
      });
      const member = await tx.circleMember.findUnique({ where: { circleId_userId: { circleId: circle.id, userId } } });
      if (member?.status === 'ACTIVE') return null;
      const open = await tx.circlePassOffer.findFirst({ where: { circleId: circle.id, friendId: userId, status: { not: 'WITHDRAWN' }, expiresAt: { gt: now } } });
      if (open) return open.status === 'PENDING' ? open.id : null;
      const row = await tx.circlePassOffer.create({
        data: { circleId: circle.id, friendId: userId, days: link.days, expiresAt: new Date(now.getTime() + PASS_OFFER_OPEN_DAYS * DAY) },
      });
      return row.id;
    });

    const [member, user, pass] = await Promise.all([
      this.prisma.circleMember.findUnique({ where: { circleId_userId: { circleId: circle.id, userId } }, select: { status: true } }),
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { relationshipStatus: true, participantProfile: { select: { status: true } } } }),
      this.prisma.circlePass.findFirst({ where: { circleId: circle.id, seekerId: userId, revokedAt: null, expiresAt: { gt: now } }, select: { id: true } }),
    ]);
    if (member?.status === 'ACTIVE') return { ...base, status: 'MEMBER' };
    // Not single: friends now, but passes are for singles (ADR 0048).
    if (user.relationshipStatus && user.relationshipStatus !== 'SINGLE') return { ...base, status: 'NOT_FOR_YOU' };
    if (pass) return { ...base, status: 'STARTED' };
    if (!offerId || user.participantProfile?.status !== 'ACTIVE') return { ...base, status: 'WAITING' };
    try {
      await this.circles.respondPassOffer(userId, offerId, true, requestId);
      return { ...base, status: 'STARTED' };
    } catch (e) {
      if (e instanceof AppError && (e.code === 'NOT_READY' || e.code === 'RECOMMENDER_ONLY')) return { ...base, status: 'WAITING' };
      throw e;
    }
  }

  private recent(at: Date | null, now: Date) {
    return !!at && at.getTime() > now.getTime() - REJOIN_AFTER_DAYS * DAY;
  }

  private async roleIn(userId: string, circleId: string): Promise<'COORDINATOR' | 'MEMBER'> {
    const circle = await this.prisma.circle.findUnique({ where: { id: circleId }, select: { ownerId: true } });
    if (!circle) throw notFound();
    if (circle.ownerId === userId) return 'COORDINATOR';
    const member = await this.prisma.circleMember.count({ where: { circleId, userId, status: 'ACTIVE' } });
    if (!member) throw notFound();
    return 'MEMBER';
  }
}
