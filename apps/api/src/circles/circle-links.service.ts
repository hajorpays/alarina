import { HttpStatus, Injectable } from '@nestjs/common';
import type { CircleLinkClaim, CircleLinkView } from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { CryptoService } from '../crypto/crypto.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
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
 * Shareable circle links (ADR 0041). The coordinator's link brings whoever opens it into the
 * circle; a member's link brings them in as a suggestion the coordinator decides. Opening the
 * link yourself is your yes, so nobody is ever added without acting. The usual rules still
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
  ) {}

  /**
   * A link for this circle, from the coordinator or a member. Made fresh each time you share, so
   * links already sent keep working until they expire or you stop them all.
   */
  async create(userId: string, circleId: string, requestId?: string): Promise<CircleLinkView> {
    const role = await this.roleIn(userId, circleId);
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
   * Someone signed in opened a link. They're put in the circle (coordinator's link) or put
   * forward to the coordinator (member's link). If their profile isn't finished yet, the invite
   * waits for them, and they say yes once it is.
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
      if (blocked) throw LINK_NOT_VALID();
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

    // Opening the link was their yes: say it for them now, if their profile is ready.
    try {
      await this.circles.acceptInvite(userId, circle.id, {}, requestId);
      return { circleId: circle.id, status: fromCoordinator ? 'JOINED' : 'ASKED' };
    } catch (e) {
      // Not ready yet (no finished profile, or the circle's requirements): the invite waits.
      if (e instanceof AppError && (e.code === 'NOT_READY' || e.code === 'REQUIREMENTS_NOT_MET')) {
        await this.prisma.$transaction((tx) => this.notifications.record(tx, [userId], 'CIRCLE_UPDATE', invited.id));
        return { circleId: circle.id, status: 'INVITED' };
      }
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
