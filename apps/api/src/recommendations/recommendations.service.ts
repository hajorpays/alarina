import { HttpStatus, Injectable } from '@nestjs/common';
import type { Prisma, Recommendation } from '@prisma/client';
import {
  recommenderVisibleStatus,
  type GivenRecommendation,
  type ReceivedRecommendation,
} from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import { ConsentService } from '../consent/consent.service';
import { CryptoService } from '../crypto/crypto.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { CreateRecommendationDto } from './dto';

const FALLBACK_NAME = 'A friend';
const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");

export function toGiven(
  r: Pick<Recommendation, 'id' | 'status' | 'createdAt'>,
): GivenRecommendation {
  return {
    id: r.id,
    status: recommenderVisibleStatus(r.status),
    createdAt: r.createdAt.toISOString(),
  };
}

/**
 * Friend recommendations (CLAUDE.md §6.5 B, invariant 4). Only someone the participant has put in
 * their Trusted Circle can write one; it reaches the participant's record only once they accept
 * it. The author never learns whether it was accepted or declined, and others never learn who
 * wrote it.
 */
@Injectable()
export class RecommendationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly consent: ConsentService,
    private readonly notifications: NotificationsService,
  ) {}

  private async log(
    db: Db,
    actorUserId: string,
    action: string,
    targetId: string,
    requestId?: string,
    metadata?: Prisma.InputJsonObject,
  ) {
    await this.audit.record(
      {
        actorType: 'USER',
        actorUserId,
        action,
        targetType: 'recommendation',
        targetId,
        metadata,
        requestId,
      },
      db,
    );
  }

  // ─── Recommender side ──────────────────────────────────────────────────────

  async create(
    recommenderId: string,
    dto: CreateRecommendationDto,
    requestId?: string,
  ): Promise<GivenRecommendation> {
    return this.prisma.$transaction(async (tx) => {
      // Object-level check: the grant must be to the caller, active, for a live participant.
      const grant = await tx.trustedCircleMember.findFirst({
        where: {
          id: dto.trustId,
          matchmakerId: recommenderId,
          status: 'ACTIVE',
          participant: {
            status: 'ACTIVE',
            participantProfile: { status: { in: ['ONBOARDING', 'ACTIVE'] } },
          },
        },
        select: { participantId: true },
      });
      if (!grant) throw notFound();
      const me = await tx.user.findUniqueOrThrow({
        where: { id: recommenderId },
        select: { preferredName: true },
      });
      if (!me.preferredName) {
        throw new AppError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'NAME_REQUIRED',
          'Add the name your friends know you by first, so they can see it is from you.',
        );
      }
      const participantId = grant.participantId;
      await lockKey(tx, `recommendation:${participantId}:${recommenderId}`);
      const existing = await tx.recommendation.findUnique({
        where: { participantId_recommenderId: { participantId, recommenderId } },
      });
      // One per friend. The same answer whatever its state, so a decline is never revealed.
      if (existing && existing.status !== 'REVOKED') {
        throw new AppError(
          HttpStatus.CONFLICT,
          'ALREADY_RECOMMENDED',
          "You've already written a recommendation for them.",
        );
      }
      const data = {
        relationship: dto.relationship,
        acquaintance: dto.acquaintance ?? null,
        noteEncrypted: dto.note ? this.crypto.encrypt(dto.note) : null,
        shareNote: false,
        hideRecommender: dto.hideMyName ?? false,
        status: 'PENDING' as const,
        respondedAt: null,
        revokedAt: null,
      };
      const rec = existing
        ? await tx.recommendation.update({
            where: { id: existing.id },
            data: { ...data, createdAt: new Date() },
          })
        : await tx.recommendation.create({ data: { participantId, recommenderId, ...data } });
      await this.notifications.record(tx, [participantId], 'RECOMMENDATION_WAITING', rec.id);
      await this.log(tx, recommenderId, 'recommendation.submitted', rec.id, requestId, {
        relationship: dto.relationship,
        hasNote: Boolean(dto.note),
        hideRecommender: dto.hideMyName ?? false,
      });
      return toGiven(rec);
    });
  }

  /** The author withdraws it at any time; the note is deleted. */
  async revoke(
    recommenderId: string,
    id: string,
    requestId?: string,
  ): Promise<GivenRecommendation> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.recommendation.updateMany({
        where: { id, recommenderId, status: { in: ['PENDING', 'ACCEPTED'] } },
        data: { status: 'REVOKED', revokedAt: new Date(), noteEncrypted: null, shareNote: false },
      });
      if (count === 0) throw notFound();
      await this.log(tx, recommenderId, 'recommendation.revoked', id, requestId);
      return toGiven(await tx.recommendation.findUniqueOrThrow({ where: { id } }));
    });
  }

  // ─── Participant side ──────────────────────────────────────────────────────

  private async requireParticipant(db: Db, userId: string) {
    const p = await db.participantProfile.findUnique({
      where: { userId },
      select: { status: true },
    });
    if (!p || p.status === 'WITHDRAWN') {
      throw new AppError(
        HttpStatus.CONFLICT,
        'PARTICIPATION_NOT_STARTED',
        'Join matchmaking first to receive recommendations.',
      );
    }
  }

  async received(participantId: string): Promise<ReceivedRecommendation[]> {
    await this.requireParticipant(this.prisma, participantId);
    const rows = await this.prisma.recommendation.findMany({
      where: { participantId, status: { in: ['PENDING', 'ACCEPTED'] } },
      include: { recommender: { select: { preferredName: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      // Null when the recommender chose not to be named; the app shows how they know you instead.
      recommenderName: r.hideRecommender ? null : (r.recommender.preferredName ?? FALLBACK_NAME),
      relationship: r.relationship,
      acquaintance: r.acquaintance,
      note: r.noteEncrypted ? this.crypto.decrypt(r.noteEncrypted) : null,
      status: r.status as 'PENDING' | 'ACCEPTED',
      shareNote: r.shareNote,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  /** Accepting attaches it to the participant's record (their consent — CLAUDE.md §6.5 B). */
  async accept(
    participantId: string,
    id: string,
    shareNote: boolean,
    requestId?: string,
  ): Promise<ReceivedRecommendation[]> {
    await this.prisma.$transaction(async (tx) => {
      await this.requireParticipant(tx, participantId);
      const { count } = await tx.recommendation.updateMany({
        where: { id, participantId, status: 'PENDING' },
        data: { status: 'ACCEPTED', respondedAt: new Date(), shareNote },
      });
      if (count === 0) throw notFound();
      await this.consent.grant(
        tx,
        participantId,
        'RECOMMENDATION_DISCLOSURE',
        'WEB_SETTINGS',
        requestId,
      );
      await this.log(tx, participantId, 'recommendation.accepted', id, requestId, { shareNote });
    });
    return this.received(participantId);
  }

  /** Declining a pending one, or removing an accepted one. The note is deleted. */
  async decline(
    participantId: string,
    id: string,
    requestId?: string,
  ): Promise<ReceivedRecommendation[]> {
    await this.prisma.$transaction(async (tx) => {
      await this.requireParticipant(tx, participantId);
      const { count } = await tx.recommendation.updateMany({
        where: { id, participantId, status: { in: ['PENDING', 'ACCEPTED'] } },
        data: {
          status: 'DECLINED',
          respondedAt: new Date(),
          noteEncrypted: null,
          shareNote: false,
        },
      });
      if (count === 0) throw notFound();
      await this.log(tx, participantId, 'recommendation.declined', id, requestId);
    });
    return this.received(participantId);
  }

  async setShareNote(
    participantId: string,
    id: string,
    shareNote: boolean,
    requestId?: string,
  ): Promise<ReceivedRecommendation[]> {
    await this.prisma.$transaction(async (tx) => {
      await this.requireParticipant(tx, participantId);
      const { count } = await tx.recommendation.updateMany({
        where: { id, participantId, status: 'ACCEPTED' },
        data: { shareNote },
      });
      if (count === 0) throw notFound();
      await this.log(tx, participantId, 'recommendation.share_changed', id, requestId, {
        shareNote,
      });
    });
    return this.received(participantId);
  }
}
