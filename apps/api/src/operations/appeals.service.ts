import { HttpStatus, Injectable } from '@nestjs/common';
import type { SafetyAppeal, SafetyIncident } from '@prisma/client';
import type { AppealQueueItem, SuspendedSignIn } from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { CryptoService } from '../crypto/crypto.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { SafetyReviewService } from '../safety/safety-review.service';

const TOKEN_MS = 15 * 60_000;
const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");
const badToken = () =>
  new AppError(
    HttpStatus.UNPROCESSABLE_ENTITY,
    'APPEAL_UNAVAILABLE',
    'This appeal link has expired. Sign in again to get a new one.',
  );

interface TokenBody {
  u: string;
  i: string;
  e: number;
}

/**
 * Appeals against a suspension (ADR 0020). A suspended person cannot sign in, so the sign-in
 * that proved they hold the phone returns a short-lived appeal token instead of a session. One
 * appeal per decision. A different reviewer from the one who decided must review it. Reversal
 * goes through the normal, audited reinstatement.
 */
@Injectable()
export class AppealsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly safety: SafetyReviewService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Called after a successful OTP check for a suspended account. Never used for other states. */
  async forSuspendedSignIn(userId: string): Promise<SuspendedSignIn> {
    const incident = await this.latestSuspension(userId);
    if (!incident) return {};
    const appeal = await this.prisma.safetyAppeal.findUnique({
      where: { incidentId: incident.id },
      select: { status: true },
    });
    if (appeal) return { appealStatus: appeal.status };
    const body: TokenBody = { u: userId, i: incident.id, e: Date.now() + TOKEN_MS };
    return { appealToken: this.crypto.encrypt(JSON.stringify(body)) };
  }

  async submit(token: string, details: string, requestId?: string): Promise<void> {
    let body: TokenBody;
    try {
      body = JSON.parse(this.crypto.decrypt(token)) as TokenBody;
    } catch {
      throw badToken();
    }
    if (typeof body.e !== 'number' || body.e < Date.now()) throw badToken();
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `appeal:${body.i}`);
      const incident = await this.latestSuspension(body.u, tx);
      // Still the same, current suspension of a still-suspended account.
      const user = await tx.user.findUnique({ where: { id: body.u }, select: { status: true } });
      if (!incident || incident.id !== body.i || user?.status !== 'SUSPENDED') throw badToken();
      if (await tx.safetyAppeal.count({ where: { incidentId: incident.id } })) {
        throw new AppError(
          HttpStatus.CONFLICT,
          'ALREADY_APPEALED',
          'You have already asked for this decision to be reviewed.',
        );
      }
      const appeal = await tx.safetyAppeal.create({
        data: {
          userId: body.u,
          incidentId: incident.id,
          detailsEncrypted: this.crypto.encrypt(details.trim()),
        },
      });
      await this.audit.record(
        {
          actorType: 'USER',
          actorUserId: body.u,
          action: 'safety.appeal_submitted',
          targetType: 'safety_appeal',
          targetId: appeal.id,
          requestId,
        },
        tx,
      );
    });
  }

  // ─── Reviewer side ────────────────────────────────────────────────────────

  async queue(reviewerId: string, requestId?: string): Promise<AppealQueueItem[]> {
    const rows = await this.prisma.safetyAppeal.findMany({
      where: { status: 'RECEIVED' },
      include: { incident: true },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
    await this.audit.record({
      actorType: 'ADMIN',
      actorUserId: reviewerId,
      action: 'safety.appeals_viewed',
      targetType: 'safety_appeal',
      metadata: { count: rows.length },
      requestId,
    });
    return rows.map((a) => this.toItem(a));
  }

  async decide(
    reviewerId: string,
    id: string,
    decision: 'KEEP' | 'REVERSE',
    requestId?: string,
  ): Promise<AppealQueueItem> {
    const appeal = await this.prisma.safetyAppeal.findUnique({
      where: { id },
      include: { incident: true },
    });
    if (!appeal) throw notFound();
    if (appeal.status !== 'RECEIVED') {
      throw new AppError(HttpStatus.CONFLICT, 'ALREADY_RESOLVED', 'This appeal has been decided.');
    }
    if (appeal.userId === reviewerId || appeal.incident.reviewerId === reviewerId) {
      throw new AppError(
        HttpStatus.FORBIDDEN,
        'SELF_REVIEW',
        'A different reviewer from the one who made the decision must review the appeal.',
      );
    }
    if (decision === 'REVERSE') {
      await this.safety.reinstate(
        reviewerId,
        this.safety.subjectRef(appeal.userId),
        'APPEAL_UPHELD',
        requestId,
      );
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.safetyAppeal.updateMany({
        where: { id, status: 'RECEIVED' },
        data: {
          status: decision === 'REVERSE' ? 'DECISION_REVERSED' : 'DECISION_KEPT',
          reviewerId,
          decidedAt: new Date(),
        },
      });
      if (!count) {
        throw new AppError(
          HttpStatus.CONFLICT,
          'ALREADY_RESOLVED',
          'This appeal has been decided.',
        );
      }
      // Reinstated people can sign in again; tell them discreetly. A kept decision changes nothing
      // they can act on, and they will see it the next time they try to sign in.
      if (decision === 'REVERSE') {
        await this.notifications.record(tx, [appeal.userId], 'APPEAL_DECIDED', id);
      }
      await this.audit.record(
        {
          actorType: 'ADMIN',
          actorUserId: reviewerId,
          action: 'safety.appeal_decided',
          targetType: 'safety_appeal',
          targetId: id,
          metadata: { decision },
          requestId,
        },
        tx,
      );
      return tx.safetyAppeal.findUniqueOrThrow({ where: { id }, include: { incident: true } });
    });
    return this.toItem(updated);
  }

  private latestSuspension(userId: string, db: Db = this.prisma) {
    return db.safetyIncident
      .findFirst({
        where: { subjectUserId: userId, action: { in: ['SUSPENDED', 'REINSTATED'] } },
        orderBy: { createdAt: 'desc' },
      })
      .then((i) => (i?.action === 'SUSPENDED' ? i : null));
  }

  private toItem(a: SafetyAppeal & { incident: SafetyIncident }): AppealQueueItem {
    return {
      id: a.id,
      subjectRef: this.safety.subjectRef(a.userId),
      action: a.incident.action,
      reasonCode: a.incident.reasonCode,
      decidedAt: a.incident.createdAt.toISOString(),
      details: a.detailsEncrypted ? this.crypto.decrypt(a.detailsEncrypted) : null,
      appealedAt: a.createdAt.toISOString(),
      status: a.status,
    };
  }
}
