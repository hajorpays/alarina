import { HttpStatus, Injectable } from '@nestjs/common';
import type { CircleEmailInvite, CircleInviteClaim } from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { CryptoService } from '../crypto/crypto.service';
import { NominationsService } from '../nominations/nominations.service';
import { effectiveStatus } from '../nominations/nomination-summary';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService, type Db } from '../prisma/prisma.service';
import type { CreateCircleEmailInviteDto } from './dto';

const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");
const LINK_NOT_VALID = () =>
  new AppError(HttpStatus.NOT_FOUND, 'INVITATION_NOT_FOUND', "This invite link isn't valid any more. Ask your friend to send a new one.");

const DAY = 86_400_000;
/** Same pause as an in-app invite: someone who said no isn't asked into this circle again soon. */
const REINVITE_AFTER_DECLINE_DAYS = 90;

/**
 * A coordinator invites a friend into their circle by name and email (ADR 0037). It rides on the
 * email invitation (secure link, limits, opt-out). The friend always says yes in the app first,
 * and only shows in the circle once their profile and photo are done (acceptInvite checks that).
 *
 * Whether the address already has an account is never revealed: the coordinator gets the same
 * answer either way, and the invite only becomes a circle invite when the person themselves
 * signs in with that address, or opens the link while signed in.
 */
@Injectable()
export class CircleEmailInvitesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly nominations: NominationsService,
  ) {}

  async create(ownerId: string, dto: CreateCircleEmailInviteDto, requestId?: string): Promise<CircleEmailInvite[]> {
    const circle = await this.ownedCircle(ownerId, dto.circleId);
    await this.nominations.create(
      ownerId,
      { channel: 'EMAIL', email: dto.email, nomineeName: dto.name, message: dto.message, relationship: 'FRIEND' },
      requestId,
      circle.id,
    );
    return this.list(ownerId, circle.id);
  }

  /** "Invited" until they join; an invite nobody took up drops off when it expires. */
  async list(ownerId: string, circleId?: string): Promise<CircleEmailInvite[]> {
    const circle = await this.ownedCircle(ownerId, circleId);
    const now = new Date();
    const rows = await this.prisma.nomination.findMany({
      // Friend set-ups have their own list, which never shows a "no" (ADR 0055).
      where: { circleId: circle.id, nominatorId: ownerId, draft: { is: null }, invitation: { is: { status: { in: ['PENDING', 'ACCEPTED'] } } } },
      include: { invitation: true },
      orderBy: { createdAt: 'desc' },
    });
    const joinedIds = new Set(
      (
        await this.prisma.circleMember.findMany({
          where: { circleId: circle.id, status: 'ACTIVE', userId: { in: rows.flatMap((r) => (r.invitation?.acceptedUserId ? [r.invitation.acceptedUserId] : [])) } },
          select: { userId: true },
        })
      ).map((m) => m.userId),
    );
    return rows.flatMap((r): CircleEmailInvite[] => {
      const inv = r.invitation!;
      const joined = !!inv.acceptedUserId && joinedIds.has(inv.acceptedUserId);
      if (!joined && inv.expiresAt <= now) return [];
      return [
        {
          id: r.id,
          name: r.nomineeNameEncrypted ? this.crypto.decrypt(r.nomineeNameEncrypted) : null,
          status: joined ? 'JOINED' : 'INVITED',
          createdAt: r.createdAt.toISOString(),
          expiresAt: inv.expiresAt.toISOString(),
        },
      ];
    });
  }

  /** Takes the invite back, including the in-app invite if they already picked it up. */
  async withdraw(ownerId: string, id: string, requestId?: string): Promise<CircleEmailInvite[]> {
    const n = await this.prisma.nomination.findFirst({ where: { id, nominatorId: ownerId, circleId: { not: null } }, include: { invitation: true } });
    if (!n?.circleId || !n.invitation) throw notFound();
    const circleId = n.circleId;
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      await tx.invitation.updateMany({ where: { id: n.invitation!.id, status: { in: ['PENDING', 'ACCEPTED'] } }, data: { status: 'WITHDRAWN', closedAt: now } });
      const userId = n.invitation!.acceptedUserId;
      if (userId) await tx.circleMember.deleteMany({ where: { circleId, userId, status: 'INVITED', broughtById: null } });
      await this.audit.record({ actorType: 'USER', actorUserId: ownerId, action: 'circle.email_invite_withdrawn', targetType: 'nomination', targetId: n.id, requestId }, tx);
    });
    return this.list(ownerId, circleId);
  }

  /** The invite link opened in the app by someone signed in: it becomes their circle invite. */
  async claim(userId: string, token: string, requestId?: string): Promise<CircleInviteClaim> {
    const inv = await this.prisma.invitation.findUnique({
      where: { tokenHash: this.crypto.sha256(token) },
      include: { nomination: { select: { id: true, circleId: true, nominatorId: true } } },
    });
    const circleId = inv?.nomination.circleId;
    if (!inv || !circleId) throw LINK_NOT_VALID();
    const status = effectiveStatus(inv, new Date());
    // Already theirs (opened twice): just show the circle again.
    if (status === 'ACCEPTED' && inv.acceptedUserId === userId) return { circleId };
    if (status !== 'PENDING') throw LINK_NOT_VALID();
    if (inv.nomination.nominatorId === userId) throw LINK_NOT_VALID();
    await this.prisma.$transaction((tx) => this.take(tx, userId, inv.id, inv.nomination.id, circleId, inv.nomination.nominatorId, requestId));
    return { circleId };
  }

  /**
   * Invites sent to an address this person signed up or signs in with turn into circle invites.
   * Cheap when there are none; called whenever their circles are listed.
   */
  async claimByEmail(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { emailHash: true, emailVerifiedAt: true } });
    if (!user?.emailHash || !user.emailVerifiedAt) return;
    const open = await this.prisma.invitation.findMany({
      where: { status: 'PENDING', expiresAt: { gt: new Date() }, nomination: { contactHash: user.emailHash, circleId: { not: null }, nominatorId: { not: userId } } },
      select: { id: true, nomination: { select: { id: true, circleId: true, nominatorId: true } } },
    });
    for (const inv of open) {
      await this.prisma.$transaction((tx) => this.take(tx, userId, inv.id, inv.nomination.id, inv.nomination.circleId!, inv.nomination.nominatorId));
    }
  }

  private async take(tx: Db, userId: string, invitationId: string, nominationId: string, circleId: string, ownerId: string, requestId?: string) {
    const now = new Date();
    const { count } = await tx.invitation.updateMany({
      where: { id: invitationId, status: 'PENDING', expiresAt: { gt: now } },
      data: { status: 'ACCEPTED', respondedAt: now, closedAt: now, acceptedUserId: userId },
    });
    if (count === 0) return; // someone else's run took it first
    await lockKey(tx, `circle-member:${circleId}:${userId}`);
    // The circle is still the coordinator's, and neither has blocked the other.
    const [circle, blocked] = await Promise.all([
      tx.circle.findFirst({ where: { id: circleId, ownerId }, select: { id: true } }),
      tx.block.count({ where: { OR: [{ blockerId: userId, blockedId: ownerId }, { blockerId: ownerId, blockedId: userId }] } }),
    ]);
    if (!circle || blocked) return;
    const existing = await tx.circleMember.findUnique({ where: { circleId_userId: { circleId, userId } } });
    if (existing && ['ACTIVE', 'INVITED', 'REQUESTED'].includes(existing.status)) return;
    if (existing && (existing.status === 'REMOVED' || (existing.status === 'DECLINED' && !!existing.decidedAt && existing.decidedAt.getTime() > now.getTime() - REINVITE_AFTER_DECLINE_DAYS * DAY))) return;
    // From the coordinator, so it carries their vouch: saying yes puts you straight in.
    const data = { status: 'INVITED' as const, quietDecline: false, vouch: 'KNOWN_PERSONALLY' as const, broughtById: null, invitedAt: now, decidedAt: null, joinedAt: null };
    const row = existing
      ? await tx.circleMember.update({ where: { id: existing.id }, data })
      : await tx.circleMember.create({ data: { circleId, userId, ...data } });
    await this.notifications.record(tx, [userId], 'CIRCLE_UPDATE', row.id);
    await this.audit.record(
      { actorType: 'USER', actorUserId: userId, action: 'circle.email_invite_claimed', targetType: 'nomination', targetId: nominationId, requestId },
      tx,
    );
  }

  private async ownedCircle(ownerId: string, circleId?: string) {
    const circle = await this.prisma.circle.findFirst({ where: { ownerId, ...(circleId ? { id: circleId } : {}) }, orderBy: { createdAt: 'asc' } });
    if (!circle) throw notFound();
    return circle;
  }
}
