import { HttpStatus, Injectable } from '@nestjs/common';
import type { Prisma, Report, SafetyActionType } from '@prisma/client';
import {
  SUBJECT_REF_LENGTH,
  type AccessPurpose,
  type SafetyAction,
  type SafetyCaseView,
  type SafetyEvidenceMessage,
  type SafetyQueueItem,
  type SafetyReasonCode,
} from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import { CryptoService } from '../crypto/crypto.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { ConversationsService } from '../conversations/conversations.service';
import { MatchingService } from '../matching/matching.service';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';

const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");

/**
 * The safety console (CLAUDE.md §5.4, §6.13; ADRs 0010, 0016). SAFETY_REVIEWER and SUPER_ADMIN
 * only. The queue is pseudonymous; the only message content a reviewer can ever see is what a
 * reporter shared with their report, and opening it requires a coded purpose and is audited.
 * Decisions are reason-coded and recorded as safety incidents.
 */
@Injectable()
export class SafetyReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly conversations: ConversationsService,
    private readonly matching: MatchingService,
    private readonly realtime: RealtimeService,
  ) {}

  subjectRef(userId: string): string {
    return this.crypto.sha256(`subject:${userId}`).slice(0, SUBJECT_REF_LENGTH);
  }

  private async log(
    db: Db,
    reviewerId: string,
    action: string,
    targetType: string,
    targetId: string | undefined,
    metadata?: Prisma.InputJsonObject,
    requestId?: string,
  ) {
    await this.audit.record(
      {
        actorType: 'ADMIN',
        actorUserId: reviewerId,
        action,
        targetType,
        targetId,
        metadata,
        requestId,
      },
      db,
    );
  }

  /**
   * Automatic flags (ADR 0058): people whose photos our check keeps flagging. Pseudonymous like the
   * report queue, counts only, never the photos. Viewing is audited.
   */
  async flags(reviewerId: string, requestId?: string): Promise<{ id: string; subjectRef: string; kind: string; count: number; createdAt: string }[]> {
    const rows = await this.prisma.safetyFlag.findMany({ where: { resolvedAt: null }, orderBy: { createdAt: 'asc' }, take: 100 });
    await this.log(this.prisma, reviewerId, 'safety.flags_viewed', 'safety_flag', undefined, { count: rows.length }, requestId);
    return rows.map((f) => ({ id: f.id, subjectRef: this.subjectRef(f.subjectUserId), kind: f.kind, count: f.count, createdAt: f.createdAt.toISOString() }));
  }

  async resolveFlag(reviewerId: string, id: string, requestId?: string): Promise<void> {
    const { count } = await this.prisma.safetyFlag.updateMany({ where: { id, resolvedAt: null }, data: { resolvedAt: new Date() } });
    if (!count) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");
    await this.log(this.prisma, reviewerId, 'safety.flag_resolved', 'safety_flag', id, undefined, requestId);
  }

  async queue(
    reviewerId: string,
    status: 'OPEN' | 'RESOLVED' = 'OPEN',
    requestId?: string,
  ): Promise<SafetyQueueItem[]> {
    const rows = await this.prisma.report.findMany({
      where: status === 'OPEN' ? { status: { in: ['OPEN', 'IN_REVIEW'] } } : { status: 'RESOLVED' },
      orderBy: { createdAt: status === 'OPEN' ? 'asc' : 'desc' },
      take: 100,
    });
    const counts = await this.prisma.report.groupBy({
      by: ['reportedUserId'],
      where: { reportedUserId: { in: rows.map((r) => r.reportedUserId) } },
      _count: { _all: true },
    });
    const byUser = new Map(counts.map((c) => [c.reportedUserId, c._count._all]));
    await this.log(
      this.prisma,
      reviewerId,
      'safety.queue_viewed',
      'report',
      undefined,
      {
        status,
        count: rows.length,
      },
      requestId,
    );
    return rows.map((r) => this.toItem(r, byUser.get(r.reportedUserId) ?? 1));
  }

  private toItem(r: Report, reportsAgainstSubject: number): SafetyQueueItem {
    return {
      id: r.id,
      category: r.category,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      subjectRef: this.subjectRef(r.reportedUserId),
      reportsAgainstSubject,
      hasDetails: Boolean(r.detailsEncrypted),
      evidenceMessages: r.evidenceCount,
      legalHold: r.legalHold,
    };
  }

  private async ownReport(db: Db, reviewerId: string, id: string) {
    const r = await db.report.findUnique({ where: { id }, include: { incident: true } });
    if (!r) throw notFound();
    // Nobody reviews a case they are part of.
    if (r.reporterId === reviewerId || r.reportedUserId === reviewerId) {
      throw new AppError(
        HttpStatus.FORBIDDEN,
        'SELF_REVIEW',
        'You cannot review a case you are part of.',
      );
    }
    return r;
  }

  /** Opens a case, including any content the reporter shared. Requires a coded purpose. */
  async open(
    reviewerId: string,
    id: string,
    purpose: AccessPurpose,
    requestId?: string,
  ): Promise<SafetyCaseView> {
    return this.prisma.$transaction(async (tx) => {
      const r = await this.ownReport(tx, reviewerId, id);
      if (r.status === 'OPEN') {
        await tx.report.update({ where: { id }, data: { status: 'IN_REVIEW' } });
        r.status = 'IN_REVIEW';
      }
      await this.log(
        tx,
        reviewerId,
        'safety.case_opened',
        'report',
        id,
        {
          purpose,
          evidence: r.evidenceCount,
        },
        requestId,
      );
      return this.caseView(tx, r);
    });
  }

  /**
   * One reported photo, video or voice note. Only from a case already opened with a coded
   * purpose, never by the people in it, and every look is audited (ADR 0052).
   */
  async evidenceMedia(reviewerId: string, id: string, mediaId: string, requestId?: string): Promise<{ data: Buffer; mime: string }> {
    return this.prisma.$transaction(async (tx) => {
      const r = await this.ownReport(tx, reviewerId, id);
      if (r.status === 'OPEN') {
        throw new AppError(HttpStatus.CONFLICT, 'CASE_NOT_OPEN', 'Open the case with a purpose first.');
      }
      const m = await tx.reportMedia.findFirst({ where: { id: mediaId, reportId: r.id } });
      if (!m) throw notFound();
      await this.log(tx, reviewerId, 'safety.evidence_media_viewed', 'report', id, { mediaId, kind: m.kind }, requestId);
      return { data: this.crypto.decryptBytes(Buffer.from(m.data)), mime: m.mime };
    });
  }

  private async caseView(
    db: Db,
    r: Report & {
      incident: { action: SafetyActionType; reasonCode: string; createdAt: Date } | null;
    },
  ): Promise<SafetyCaseView> {
    const [subject, against, verified, history] = await Promise.all([
      db.user.findUniqueOrThrow({
        where: { id: r.reportedUserId },
        select: { status: true, matchingRestrictedAt: true, createdAt: true },
      }),
      db.report.count({ where: { reportedUserId: r.reportedUserId } }),
      db.verificationRecord.count({
        where: { userId: r.reportedUserId, status: 'VERIFIED', expiresAt: { gt: new Date() } },
      }),
      db.safetyIncident.findMany({
        where: { subjectUserId: r.reportedUserId },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
    ]);
    return {
      ...this.toItem(r, against),
      details: r.detailsEncrypted ? this.crypto.decrypt(r.detailsEncrypted) : null,
      evidence: r.evidenceEncrypted
        ? (JSON.parse(this.crypto.decrypt(r.evidenceEncrypted)) as SafetyEvidenceMessage[])
        : [],
      evidenceMedia: (
        await db.reportMedia.findMany({
          where: { reportId: r.id },
          orderBy: { sentAt: 'asc' },
          select: { id: true, sender: true, kind: true, mime: true, sentAt: true },
        })
      ).map((m) => ({
        id: m.id,
        from: m.sender as 'REPORTER' | 'REPORTED',
        kind: m.kind as 'PHOTO' | 'VIDEO' | 'VOICE',
        mime: m.mime,
        sentAt: m.sentAt.toISOString(),
      })),
      subject: {
        accountStatus: subject.status,
        restrictedFromMatching: Boolean(subject.matchingRestrictedAt),
        memberSince: subject.createdAt.toISOString(),
        identityVerified: verified > 0,
        previousActions: history.map((h) => ({
          action: h.action,
          reasonCode: h.reasonCode,
          createdAt: h.createdAt.toISOString(),
        })),
      },
      resolution: r.incident
        ? {
            action: r.incident.action as SafetyAction,
            reasonCode: r.incident.reasonCode,
            resolvedAt: (r.resolvedAt ?? r.incident.createdAt).toISOString(),
          }
        : null,
    };
  }

  /** Decide a case. Restriction and suspension take effect immediately. */
  async resolve(
    reviewerId: string,
    id: string,
    dto: { action: SafetyAction; reasonCode: SafetyReasonCode; note?: string },
    requestId?: string,
  ): Promise<SafetyCaseView> {
    const view = await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `report:${id}`);
      const r = await this.ownReport(tx, reviewerId, id);
      if (r.status === 'RESOLVED') {
        throw new AppError(
          HttpStatus.CONFLICT,
          'ALREADY_RESOLVED',
          'This case has already been decided.',
        );
      }
      const now = new Date();
      const incident = await tx.safetyIncident.create({
        data: {
          subjectUserId: r.reportedUserId,
          action: dto.action,
          reasonCode: dto.reasonCode,
          noteEncrypted: dto.note?.trim() ? this.crypto.encrypt(dto.note.trim()) : null,
          reviewerId,
        },
      });
      await tx.report.update({
        where: { id },
        data: { status: 'RESOLVED', resolvedAt: now, incidentId: incident.id },
      });
      await this.apply(tx, r.reportedUserId, dto.action, now);
      await this.log(
        tx,
        reviewerId,
        'safety.case_resolved',
        'report',
        id,
        {
          action: dto.action,
          reasonCode: dto.reasonCode,
          incidentId: incident.id,
        },
        requestId,
      );
      const fresh = await tx.report.findUniqueOrThrow({
        where: { id },
        include: { incident: true },
      });
      return { view: await this.caseView(tx, fresh), subjectId: r.reportedUserId };
    });
    if (dto.action === 'SUSPENDED') {
      this.realtime.disconnectUser(view.subjectId);
      await this.realtime.userConversationsChanged(view.subjectId);
    } else if (dto.action === 'MATCHING_RESTRICTED') {
      await this.realtime.userConversationsChanged(view.subjectId);
    }
    return view.view;
  }

  /** Returns the number of sessions ended (suspension only). */
  private async apply(tx: Db, userId: string, action: SafetyAction, now: Date): Promise<number> {
    if (action === 'NO_ACTION') return 0;
    if (action === 'MATCHING_RESTRICTED') {
      await tx.user.update({ where: { id: userId }, data: { matchingRestrictedAt: now } });
      // No new introductions; pending ones close. Existing conversations stay (they consented).
      await this.matching.closeOpenFor(tx, userId, undefined, ['QUEUED', 'AWAITING_RESPONSES']);
      return 0;
    }
    // SUSPENDED: signed out everywhere, nothing pending, and conversations become unavailable.
    await tx.user.update({ where: { id: userId }, data: { status: 'SUSPENDED' } });
    const { count } = await tx.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: now, revokedReason: 'suspended' },
    });
    await this.matching.closeOpenFor(tx, userId);
    await this.conversations.closeForUser(tx, userId, 'SAFETY_ACTION');
    await this.matching.revokeReferralsAbout(tx, userId);
    return count;
  }

  /**
   * Suspend an account directly from the admin dashboard (ADR 0062), without a report. The same
   * effect as a case decision: signed out everywhere, introductions closed, conversations made
   * unavailable. Recorded as a safety incident (so it can be appealed) and audited. The caller
   * checks who may act on whom.
   */
  async suspendAccount(
    actorId: string,
    userId: string,
    reasonCode: SafetyReasonCode,
    note: string | undefined,
    requestId?: string,
  ): Promise<number> {
    const revoked = await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `safety-user:${userId}`);
      const user = await tx.user.findUnique({ where: { id: userId }, select: { status: true } });
      if (!user || user.status === 'DELETED' || user.status === 'PENDING_DELETION') throw notFound();
      if (user.status === 'SUSPENDED') {
        throw new AppError(HttpStatus.CONFLICT, 'ALREADY_SUSPENDED', 'This account is already suspended.');
      }
      const incident = await tx.safetyIncident.create({
        data: {
          subjectUserId: userId,
          action: 'SUSPENDED',
          reasonCode,
          noteEncrypted: note?.trim() ? this.crypto.encrypt(note.trim()) : null,
          reviewerId: actorId,
        },
      });
      const count = await this.apply(tx, userId, 'SUSPENDED', new Date());
      await this.log(
        tx,
        actorId,
        'admin.member_suspended',
        'user',
        userId,
        { reasonCode, incidentId: incident.id, sessionsRevoked: count },
        requestId,
      );
      return count;
    });
    this.realtime.disconnectUser(userId);
    await this.realtime.userConversationsChanged(userId);
    return revoked;
  }

  /**
   * Lift a suspension from the admin dashboard (ADR 0062). A removal from matching is a separate
   * decision and stays. Closed introductions and conversations stay closed, as with reinstatement.
   */
  async restoreAccount(
    actorId: string,
    userId: string,
    reasonCode: SafetyReasonCode,
    requestId?: string,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `safety-user:${userId}`);
      const user = await tx.user.findUnique({ where: { id: userId }, select: { status: true } });
      if (!user || user.status === 'DELETED' || user.status === 'PENDING_DELETION') throw notFound();
      if (user.status !== 'SUSPENDED') {
        throw new AppError(HttpStatus.CONFLICT, 'NOT_SUSPENDED', 'This account is not suspended.');
      }
      await tx.user.update({ where: { id: userId }, data: { status: 'ACTIVE' } });
      const incident = await tx.safetyIncident.create({
        data: { subjectUserId: userId, action: 'REINSTATED', reasonCode, reviewerId: actorId },
      });
      await this.log(
        tx,
        actorId,
        'admin.member_restored',
        'user',
        userId,
        { reasonCode, incidentId: incident.id },
        requestId,
      );
    });
  }

  /** Lift a restriction or suspension. Closed introductions and conversations stay closed. */
  async reinstate(
    reviewerId: string,
    subjectRef: string,
    reasonCode: SafetyReasonCode,
    requestId?: string,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const candidates = await tx.safetyIncident.findMany({
        where: { action: { in: ['MATCHING_RESTRICTED', 'SUSPENDED'] } },
        select: { subjectUserId: true },
        distinct: ['subjectUserId'],
      });
      const userId = candidates
        .map((c) => c.subjectUserId)
        .find((u) => this.subjectRef(u) === subjectRef);
      if (!userId) throw notFound();
      if (userId === reviewerId) {
        throw new AppError(
          HttpStatus.FORBIDDEN,
          'SELF_REVIEW',
          'You cannot review a case you are part of.',
        );
      }
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      if (user.status !== 'SUSPENDED' && !user.matchingRestrictedAt) return;
      await tx.user.update({
        where: { id: userId },
        data: {
          matchingRestrictedAt: null,
          ...(user.status === 'SUSPENDED' ? { status: 'ACTIVE' as const } : {}),
        },
      });
      const incident = await tx.safetyIncident.create({
        data: { subjectUserId: userId, action: 'REINSTATED', reasonCode, reviewerId },
      });
      await this.log(
        tx,
        reviewerId,
        'safety.reinstated',
        'safety_incident',
        incident.id,
        {
          reasonCode,
        },
        requestId,
      );
    });
  }

  /** SUPER_ADMIN only: keep a case's content beyond its retention date for a documented legal reason. */
  async setLegalHold(adminId: string, id: string, hold: boolean, requestId?: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.ownReport(tx, adminId, id);
      await tx.report.update({ where: { id }, data: { legalHold: hold } });
      await this.log(
        tx,
        adminId,
        hold ? 'safety.legal_hold_set' : 'safety.legal_hold_released',
        'report',
        id,
        undefined,
        requestId,
      );
    });
  }
}
