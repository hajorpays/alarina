import { joined, JOINED_SELECT } from '../common/face';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { TrustPermission } from '@prisma/client';
import {
  trustInviteLink,
  trustInviteMessage,
  type TrustedByEntry,
  type TrustedCircleView,
  type TrustInviteCreated,
  type TrustInviteView,
} from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { AuditService } from '../audit/audit.service';
import { CryptoService } from '../crypto/crypto.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { MatchingService } from '../matching/matching.service';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { toGiven } from '../recommendations/recommendations.service';

const MAX_PENDING_INVITES = 10;
const FALLBACK_NAME = 'A friend';

const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");
const inviteInvalid = () =>
  new AppError(
    HttpStatus.NOT_FOUND,
    'TRUST_INVITE_INVALID',
    "This link isn't valid any more. Ask your friend to send a new one.",
  );

/**
 * Trusted Circle (CLAUDE.md §6.7). Participants grant matchmakers a permission level; matchmakers
 * learn only the participant's name and that level — never preferences, answers or conversations.
 * Matchmakers join via a link the participant shares, so no one can test whether a phone number
 * has an account (ADR 0013).
 */
@Injectable()
export class TrustedCircleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly matching: MatchingService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private async requireParticipant(db: Db, userId: string) {
    const p = await db.participantProfile.findUnique({
      where: { userId },
      select: JOINED_SELECT,
    });
    if (!joined(p)) {
      throw new AppError(
        HttpStatus.CONFLICT,
        'PARTICIPATION_NOT_STARTED',
        'Join matchmaking first to build your trusted circle.',
      );
    }
  }

  private async log(
    db: Db,
    actorUserId: string,
    action: string,
    targetId: string,
    requestId?: string,
    metadata?: Record<string, string>,
  ) {
    await this.audit.record(
      {
        actorType: 'USER',
        actorUserId,
        action,
        targetType: 'trusted_circle',
        targetId,
        metadata,
        requestId,
      },
      db,
    );
  }

  // ─── Participant side ──────────────────────────────────────────────────────

  async view(userId: string, now = new Date()): Promise<TrustedCircleView> {
    await this.requireParticipant(this.prisma, userId);
    const [members, invites, accepted] = await Promise.all([
      this.prisma.trustedCircleMember.findMany({
        where: { participantId: userId, status: 'ACTIVE', matchmaker: { status: 'ACTIVE' } },
        include: { matchmaker: { select: { preferredName: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.trustInvite.findMany({
        where: { participantId: userId, acceptedAt: null, revokedAt: null, expiresAt: { gt: now } },
        orderBy: { createdAt: 'desc' },
      }),
      // People whose invitation you accepted — you already know each other.
      this.prisma.invitation.findMany({
        where: { acceptedUserId: userId, status: 'ACCEPTED' },
        include: {
          nomination: {
            select: {
              nominatorId: true,
              nominator: { select: { preferredName: true, status: true } },
            },
          },
        },
        orderBy: { respondedAt: 'desc' },
      }),
    ]);
    const memberIds = new Set(members.map((m) => m.matchmakerId));
    const seen = new Set<string>();
    const suggestions = accepted.flatMap((inv) => {
      const n = inv.nomination;
      if (n.nominatorId === userId || memberIds.has(n.nominatorId) || seen.has(n.nominatorId))
        return [];
      if (n.nominator.status !== 'ACTIVE' || !n.nominator.preferredName) return [];
      seen.add(n.nominatorId);
      return [{ invitationId: inv.id, name: n.nominator.preferredName }];
    });
    return {
      members: members.map((m) => ({
        id: m.id,
        name: m.matchmaker.preferredName ?? FALLBACK_NAME,
        permission: m.permission,
        since: m.createdAt.toISOString(),
      })),
      pendingInvites: invites.map((i) => ({
        id: i.id,
        permission: i.permission,
        expiresAt: i.expiresAt.toISOString(),
      })),
      suggestions,
    };
  }

  async createInvite(
    userId: string,
    permission: TrustPermission,
    requestId?: string,
  ): Promise<TrustInviteCreated> {
    const token = this.crypto.randomToken(32);
    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `trust-invites:${userId}`);
      await this.requireParticipant(tx, userId);
      const user = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: { preferredName: true },
      });
      if (!user.preferredName) {
        throw new AppError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'NAME_REQUIRED',
          'Add the name your friends know you by first.',
        );
      }
      const pending = await tx.trustInvite.count({
        where: { participantId: userId, acceptedAt: null, revokedAt: null, expiresAt: { gt: now } },
      });
      if (pending >= MAX_PENDING_INVITES) {
        throw new AppError(
          HttpStatus.TOO_MANY_REQUESTS,
          'TRUST_INVITE_LIMIT',
          'You have several unused links. Cancel one before creating another.',
        );
      }
      const invite = await tx.trustInvite.create({
        data: {
          participantId: userId,
          permission,
          tokenHash: this.crypto.sha256(token),
          expiresAt: new Date(
            now.getTime() + this.config.participation.trustInviteTtlDays * 86_400_000,
          ),
        },
      });
      await this.log(tx, userId, 'trust.invite_created', invite.id, requestId, { permission });
      return { invite, name: user.preferredName };
    });
    const link = trustInviteLink(this.config.webBaseUrl, token);
    const message = trustInviteMessage(result.name, link);
    return {
      invite: {
        id: result.invite.id,
        permission: result.invite.permission,
        expiresAt: result.invite.expiresAt.toISOString(),
      },
      link,
      message,
      whatsappUrl: `https://wa.me/?text=${encodeURIComponent(message)}`,
    };
  }

  async revokeInvite(userId: string, inviteId: string, requestId?: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.trustInvite.updateMany({
        where: { id: inviteId, participantId: userId, acceptedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (count === 0) throw notFound();
      await this.log(tx, userId, 'trust.invite_revoked', inviteId, requestId);
    });
  }

  /** One-tap add of someone whose invitation the caller accepted (object-level check on the invitation). */
  async addInviter(
    userId: string,
    invitationId: string,
    permission: TrustPermission,
    requestId?: string,
  ): Promise<TrustedCircleView> {
    await this.prisma.$transaction(async (tx) => {
      await this.requireParticipant(tx, userId);
      const inv = await tx.invitation.findFirst({
        where: { id: invitationId, acceptedUserId: userId, status: 'ACCEPTED' },
        include: {
          nomination: { select: { nominatorId: true, nominator: { select: { status: true } } } },
        },
      });
      if (!inv || inv.nomination.nominator.status !== 'ACTIVE') throw notFound();
      const matchmakerId = inv.nomination.nominatorId;
      if (matchmakerId === userId) throw notFound();
      const member = await this.grant(tx, userId, matchmakerId, permission);
      await this.log(tx, userId, 'trust.member_added', member.id, requestId, {
        permission,
        via: 'inviter',
      });
    });
    return this.view(userId);
  }

  private grant(tx: Db, participantId: string, matchmakerId: string, permission: TrustPermission) {
    return tx.trustedCircleMember.upsert({
      where: { participantId_matchmakerId: { participantId, matchmakerId } },
      create: { participantId, matchmakerId, permission },
      update: { permission, status: 'ACTIVE', revokedAt: null },
    });
  }

  async updateMember(
    userId: string,
    memberId: string,
    permission: TrustPermission,
    requestId?: string,
  ): Promise<TrustedCircleView> {
    await this.prisma.$transaction(async (tx) => {
      const member = await tx.trustedCircleMember.findFirst({
        where: { id: memberId, participantId: userId, status: 'ACTIVE' },
      });
      if (!member) throw notFound();
      await tx.trustedCircleMember.update({ where: { id: memberId }, data: { permission } });
      await this.matching.revokeMatchmakerAccess(tx, userId, member.matchmakerId, permission);
      await this.log(tx, userId, 'trust.member_permission_changed', memberId, requestId, {
        permission,
      });
    });
    return this.view(userId);
  }

  /** Immediate revocation (CLAUDE.md §6.7). */
  async removeMember(userId: string, memberId: string, requestId?: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const member = await tx.trustedCircleMember.findFirst({
        where: { id: memberId, participantId: userId, status: 'ACTIVE' },
      });
      if (!member) throw notFound();
      await tx.trustedCircleMember.update({
        where: { id: memberId },
        data: { status: 'REVOKED', revokedAt: new Date() },
      });
      await this.matching.revokeMatchmakerAccess(tx, userId, member.matchmakerId, null);
      await this.log(tx, userId, 'trust.member_removed', memberId, requestId);
    });
  }

  // ─── Matchmaker side ───────────────────────────────────────────────────────

  private async usableInvite(db: Db, token: string, now: Date) {
    const invite = await db.trustInvite.findUnique({
      where: { tokenHash: this.crypto.sha256(token) },
      include: {
        participant: {
          select: {
            status: true,
            preferredName: true,
            participantProfile: { select: { status: true } },
          },
        },
      },
    });
    const ps = invite?.participant.participantProfile?.status;
    if (
      !invite ||
      invite.acceptedAt ||
      invite.revokedAt ||
      invite.expiresAt <= now ||
      invite.participant.status !== 'ACTIVE' ||
      !ps ||
      ps === 'WITHDRAWN'
    ) {
      throw inviteInvalid();
    }
    return invite;
  }

  /**
   * A usable invite as seen by someone not signed in (ADR 0030: guest recommenders). The holder
   * of the link sees exactly what a signed-in matchmaker would: a first name and a permission.
   */
  async inviteForGuest(token: string): Promise<TrustInviteView & { participantId: string }> {
    const invite = await this.usableInvite(this.prisma, token, new Date());
    return {
      participantId: invite.participantId,
      participantName: invite.participant.preferredName ?? FALLBACK_NAME,
      permission: invite.permission,
    };
  }

  async viewInvite(userId: string, token: string): Promise<TrustInviteView> {
    const invite = await this.usableInvite(this.prisma, token, new Date());
    if (invite.participantId === userId) {
      throw new AppError(
        HttpStatus.CONFLICT,
        'TRUST_SELF',
        'This is your own link — send it to a friend.',
      );
    }
    return {
      participantName: invite.participant.preferredName ?? FALLBACK_NAME,
      permission: invite.permission,
    };
  }

  async acceptInvite(userId: string, token: string, requestId?: string): Promise<TrustedByEntry> {
    return this.prisma.$transaction(async (tx) => {
      const tokenHash = this.crypto.sha256(token);
      await lockKey(tx, `trust-invite:${tokenHash}`);
      const invite = await this.usableInvite(tx, token, new Date());
      if (invite.participantId === userId) {
        throw new AppError(
          HttpStatus.CONFLICT,
          'TRUST_SELF',
          'This is your own link — send it to a friend.',
        );
      }
      const me = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: { preferredName: true },
      });
      if (!me.preferredName) {
        throw new AppError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'NAME_REQUIRED',
          'Add the name your friends know you by first, so they can see it is you.',
        );
      }
      const member = await this.grant(tx, invite.participantId, userId, invite.permission);
      await tx.trustInvite.update({
        where: { id: invite.id },
        data: { acceptedAt: new Date(), acceptedById: userId },
      });
      await this.log(tx, userId, 'trust.invite_accepted', member.id, requestId, {
        permission: invite.permission,
      });
      return {
        id: member.id,
        name: invite.participant.preferredName ?? FALLBACK_NAME,
        permission: member.permission,
        since: member.createdAt.toISOString(),
        recommendation: null,
      };
    });
  }

  /** Who trusts the caller: name and permission only, and only while their participation is live. */
  async trustedBy(userId: string): Promise<TrustedByEntry[]> {
    const rows = await this.prisma.trustedCircleMember.findMany({
      where: {
        matchmakerId: userId,
        status: 'ACTIVE',
        participant: {
          status: 'ACTIVE',
          participantProfile: { status: { in: ['ONBOARDING', 'ACTIVE'] } },
        },
      },
      include: { participant: { select: { preferredName: true } } },
      orderBy: { createdAt: 'asc' },
    });
    const recs = await this.prisma.recommendation.findMany({
      where: { recommenderId: userId, participantId: { in: rows.map((r) => r.participantId) } },
      select: { id: true, participantId: true, status: true, createdAt: true },
    });
    const byParticipant = new Map(recs.map((r) => [r.participantId, toGiven(r)]));
    return rows.map((r) => ({
      id: r.id,
      name: r.participant.preferredName ?? FALLBACK_NAME,
      permission: r.permission,
      since: r.createdAt.toISOString(),
      recommendation: byParticipant.get(r.participantId) ?? null,
    }));
  }
}
