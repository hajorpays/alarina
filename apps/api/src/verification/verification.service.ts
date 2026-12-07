import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type {
  VerificationRecord,
  VerificationReviewReason,
  VerificationStatus as DbVerificationStatus,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import {
  ageOn,
  REVIEW_DECISION_REASONS,
  VERIFICATION_STATUS_TEXT,
  type ReviewDecisionReason,
  type VerificationCase,
  type VerificationStarted,
  type VerificationStatus,
  type VerificationView,
} from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { AuditService } from '../audit/audit.service';
import { ConsentService } from '../consent/consent.service';
import { CryptoService } from '../crypto/crypto.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  IDENTITY_PROVIDER,
  type IdentityVerificationProvider,
  type NormalisedVerificationResult,
} from './identity-provider';

const DAY = 86_400_000;
/** Attempts that never reached the provider do not count towards the limit. */
const NOT_COUNTED = 'PROVIDER_UNAVAILABLE';

/** Statuses during which the verified date of birth must not change (ADR 0014). */
const DOB_LOCKING: VerificationStatus[] = ['PENDING', 'REQUIRES_REVIEW', 'VERIFIED'];

export interface VerificationSummary {
  status: VerificationStatus;
  selfieVerified: boolean;
}

/**
 * Identity verification (CLAUDE.md §6.5 A, ADR 0007). Separate from users and from
 * recommendations. Stores the outcome and provider reference only. Ambiguous results go to a
 * VERIFICATION_REVIEWER and never suspend anyone automatically.
 */
@Injectable()
export class VerificationService {
  private readonly logger = new Logger(VerificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly consent: ConsentService,
    @Inject(IDENTITY_PROVIDER) private readonly provider: IdentityVerificationProvider,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly notifications: NotificationsService,
  ) {}

  // ─── Status ────────────────────────────────────────────────────────────────

  /** The status a record represents right now (time-based expiry needs no job to be correct). */
  static effective(r: VerificationRecord | null, now = new Date()): VerificationStatus {
    if (!r) return 'NOT_STARTED';
    if ((r.status === 'VERIFIED' || r.status === 'PENDING') && r.expiresAt <= now) return 'EXPIRED';
    return r.status;
  }

  /** Attempts that never reached the provider are ignored entirely. */
  private static readonly COUNTED = {
    OR: [{ resultCode: null }, { resultCode: { not: NOT_COUNTED } }],
  };

  private latest(db: Db, userId: string) {
    return db.verificationRecord.findFirst({
      where: { userId, ...VerificationService.COUNTED },
      orderBy: { startedAt: 'desc' },
    });
  }

  async summary(db: Db, userId: string, now = new Date()): Promise<VerificationSummary> {
    const r = await this.latest(db, userId);
    const status = VerificationService.effective(r, now);
    return { status, selfieVerified: status === 'VERIFIED' && r!.selfieVerified };
  }

  /** True while the verified date of birth must not be edited. */
  async locksDateOfBirth(db: Db, userId: string): Promise<boolean> {
    return DOB_LOCKING.includes((await this.summary(db, userId)).status);
  }

  private async attemptsUsed(db: Db, userId: string, now: Date): Promise<number> {
    return db.verificationRecord.count({
      where: {
        userId,
        startedAt: {
          gt: new Date(now.getTime() - this.config.verification.attemptWindowDays * DAY),
        },
        ...VerificationService.COUNTED,
      },
    });
  }

  /**
   * A pending attempt asks the provider for its result (ADR 0047), so a check finished on the
   * provider's page shows up even where its webhook can't reach us (local development). Failures
   * are logged by status only and never change the record.
   */
  async refreshPending(userId: string): Promise<void> {
    if (!this.provider.fetchResult) return;
    const r = await this.latest(this.prisma, userId);
    if (!r || r.status !== 'PENDING' || r.provider !== this.provider.name || r.expiresAt <= new Date()) return;
    await this.collect(r.providerRef);
  }

  /** Fetches and applies the provider's result for `reference`, if it has one. */
  async collect(reference: string, force = false, requestId?: string): Promise<void> {
    if (!this.provider.fetchResult) return;
    try {
      const result = await this.provider.fetchResult(reference, force);
      if (result) await this.applyResult(result, requestId);
    } catch (e) {
      this.logger.warn(`Verification result lookup failed (${this.provider.name}): ${(e as Error).name}`);
    }
  }

  async view(userId: string, now = new Date()): Promise<VerificationView> {
    await this.refreshPending(userId);
    const [r, used, profile] = await Promise.all([
      this.latest(this.prisma, userId),
      this.attemptsUsed(this.prisma, userId, now),
      this.prisma.participantProfile.findUnique({
        where: { userId },
        select: { status: true, dateOfBirthEncrypted: true },
      }),
    ]);
    const status = VerificationService.effective(r, now);
    const attemptsRemaining = Math.max(0, this.config.verification.maxAttempts - used);
    const ready = Boolean(
      profile && profile.status !== 'WITHDRAWN' && profile.dateOfBirthEncrypted,
    );
    const canStart =
      ready &&
      attemptsRemaining > 0 &&
      (status === 'NOT_STARTED' ||
        status === 'FAILED' ||
        status === 'EXPIRED' ||
        status === 'PENDING');

    let message = VERIFICATION_STATUS_TEXT[status];
    if (!ready && status !== 'VERIFIED') {
      message = 'Join matchmaking and add your date of birth first.';
    } else if (attemptsRemaining === 0 && (status === 'FAILED' || status === 'EXPIRED')) {
      message += ` You've used your ${this.config.verification.maxAttempts} attempts for now — please try again in a few weeks, or contact support.`;
    }
    return {
      status,
      message,
      provider: this.provider.name,
      mock: this.provider.name === 'MOCK',
      selfieVerified: status === 'VERIFIED' && Boolean(r?.selfieVerified),
      startedAt: r?.startedAt.toISOString() ?? null,
      completedAt: r?.completedAt?.toISOString() ?? null,
      validUntil: status === 'VERIFIED' ? r!.expiresAt.toISOString() : null,
      canStart,
      attemptsRemaining,
    };
  }

  // ─── Starting ──────────────────────────────────────────────────────────────

  /**
   * Starts a new attempt with IDENTITY_VERIFICATION consent. An unfinished attempt is replaced.
   * The provider is called outside the transaction; if it fails, the attempt is closed and not
   * counted, and we say so rather than pretending it started.
   */
  async start(userId: string, requestId?: string): Promise<VerificationStarted> {
    const now = new Date();
    const reference = randomUUID();
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `verification:${userId}`);
      const profile = await tx.participantProfile.findUnique({
        where: { userId },
        select: { status: true, dateOfBirthEncrypted: true },
      });
      if (!profile || profile.status === 'WITHDRAWN' || !profile.dateOfBirthEncrypted) {
        throw new AppError(
          HttpStatus.CONFLICT,
          'VERIFICATION_NOT_AVAILABLE',
          'Join matchmaking and add your date of birth first.',
        );
      }
      const current = await this.latest(tx, userId);
      const status = VerificationService.effective(current, now);
      if (status === 'VERIFIED') {
        throw new AppError(
          HttpStatus.CONFLICT,
          'VERIFICATION_NOT_AVAILABLE',
          'Your identity is already verified.',
        );
      }
      if (status === 'REQUIRES_REVIEW') {
        throw new AppError(
          HttpStatus.CONFLICT,
          'VERIFICATION_IN_PROGRESS',
          'Your verification is being reviewed. We will let you know the result.',
        );
      }
      if ((await this.attemptsUsed(tx, userId, now)) >= this.config.verification.maxAttempts) {
        throw new AppError(
          HttpStatus.TOO_MANY_REQUESTS,
          'VERIFICATION_LIMIT',
          "You've reached the number of verification attempts for now. Please try again later or contact support.",
        );
      }
      if (current && current.status === 'PENDING') {
        await tx.verificationRecord.update({
          where: { id: current.id },
          data: { status: 'EXPIRED', resultCode: 'SUPERSEDED' },
        });
      }
      await this.consent.grant(tx, userId, 'IDENTITY_VERIFICATION', 'WEB_ONBOARDING', requestId);
      await tx.verificationRecord.create({
        data: {
          userId,
          provider: this.provider.name,
          providerRef: reference,
          expiresAt: new Date(now.getTime() + this.config.verification.pendingHours * 3_600_000),
        },
      });
      await this.audit.record(
        {
          actorType: 'USER',
          actorUserId: userId,
          action: 'verification.started',
          targetType: 'verification',
          targetId: reference,
          metadata: { provider: this.provider.name },
          requestId,
        },
        tx,
      );
    });

    try {
      const { redirectUrl } = await this.provider.startSession({ reference, userId });
      return { status: 'PENDING', redirectUrl, mock: this.provider.name === 'MOCK' };
    } catch (e) {
      this.logger.warn(`Verification start failed (${this.provider.name}): ${(e as Error).name}`);
      await this.prisma.verificationRecord.update({
        where: { providerRef: reference },
        data: { status: 'EXPIRED', resultCode: NOT_COUNTED },
      });
      throw new AppError(
        HttpStatus.SERVICE_UNAVAILABLE,
        'VERIFICATION_NOT_AVAILABLE',
        "We couldn't start verification just now. Please try again shortly — this attempt wasn't counted.",
      );
    }
  }

  // ─── Results ───────────────────────────────────────────────────────────────

  /**
   * Applies a provider result exactly once (idempotent: only PENDING records change). The date of
   * birth and document number are compared/hashed in memory and then discarded.
   */
  async applyResult(result: NormalisedVerificationResult, requestId?: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `verification-ref:${result.providerRef}`);
      const record = await tx.verificationRecord.findUnique({
        where: { providerRef: result.providerRef },
      });
      const now = new Date();
      if (!record || record.status !== 'PENDING' || record.expiresAt <= now) return;

      const profile = await tx.participantProfile.findUnique({
        where: { userId: record.userId },
        select: { status: true, dateOfBirthEncrypted: true },
      });
      const declaredDob =
        profile && profile.status !== 'WITHDRAWN' && profile.dateOfBirthEncrypted
          ? this.crypto.decrypt(profile.dateOfBirthEncrypted)
          : null;

      const identityHash = result.documentNumber
        ? this.crypto.lookupHash(`identity:${record.provider}:${result.documentNumber.trim()}`)
        : null;
      const dobMatches =
        result.documentDateOfBirth && declaredDob
          ? result.documentDateOfBirth === declaredDob
          : null;

      let status: DbVerificationStatus;
      let reviewReason: VerificationReviewReason | null = null;
      if (!declaredDob) {
        // Left matchmaking while the check was running: nothing to verify against.
        await tx.verificationRecord.update({
          where: { id: record.id },
          data: { status: 'EXPIRED', resultCode: 'WITHDRAWN' },
        });
        return;
      }
      if (result.outcome === 'NO_MATCH') {
        status = 'FAILED';
      } else if (
        result.outcome === 'INCONCLUSIVE' ||
        !result.selfieMatched ||
        dobMatches === null
      ) {
        status = 'REQUIRES_REVIEW';
        reviewReason = 'PROVIDER_INCONCLUSIVE';
      } else if (ageOn(result.documentDateOfBirth!, now) < 18) {
        status = 'REQUIRES_REVIEW';
        reviewReason = 'UNDER_18_ON_DOCUMENT';
      } else if (!dobMatches) {
        status = 'REQUIRES_REVIEW';
        reviewReason = 'DOB_MISMATCH';
      } else if (
        identityHash &&
        (await this.duplicatesOf(tx, identityHash, record.userId, now)).length
      ) {
        status = 'REQUIRES_REVIEW';
        reviewReason = 'DUPLICATE_IDENTITY';
      } else {
        status = 'VERIFIED';
      }

      await tx.verificationRecord.update({
        where: { id: record.id },
        data: {
          status,
          reviewReason,
          dobMatches,
          identityHash,
          selfieVerified: result.outcome === 'MATCH' && result.selfieMatched,
          resultCode: result.resultCode.slice(0, 40),
          completedAt: now,
          expiresAt:
            status === 'VERIFIED'
              ? new Date(now.getTime() + this.config.verification.validDays * DAY)
              : record.expiresAt,
        },
      });
      if (status === 'VERIFIED' || status === 'FAILED') {
        await this.notifications.record(tx, [record.userId], 'VERIFICATION_UPDATE', record.id);
      }
      await this.audit.record(
        {
          actorType: 'SYSTEM',
          action: 'verification.completed',
          targetType: 'verification',
          targetId: record.id,
          metadata: { status, ...(reviewReason ? { reviewReason } : {}) },
          requestId,
        },
        tx,
      );
    });
  }

  /** Other accounts' live verifications with the same document. */
  private async duplicatesOf(db: Db, identityHash: string, userId: string, now: Date) {
    const rows = await db.verificationRecord.findMany({
      where: {
        identityHash,
        userId: { not: userId },
        OR: [{ status: 'VERIFIED', expiresAt: { gt: now } }, { status: 'REQUIRES_REVIEW' }],
      },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }

  /** Development only: the caller's own pending mock attempt. */
  async pendingMockFor(userId: string) {
    const r = await this.prisma.verificationRecord.findFirst({
      where: { userId, provider: 'MOCK', status: 'PENDING', expiresAt: { gt: new Date() } },
      orderBy: { startedAt: 'desc' },
    });
    const p = await this.prisma.participantProfile.findUnique({
      where: { userId },
      select: { dateOfBirthEncrypted: true },
    });
    if (!r || !p?.dateOfBirthEncrypted) {
      throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No verification is waiting.');
    }
    return { providerRef: r.providerRef, declaredDob: this.crypto.decrypt(p.dateOfBirthEncrypted) };
  }

  // ─── Reviewer queue (VERIFICATION_REVIEWER) ────────────────────────────────

  async queue(
    reviewerId: string,
    scope: 'OPEN' | 'DECIDED',
    requestId?: string,
  ): Promise<VerificationCase[]> {
    const now = new Date();
    const rows = await this.prisma.verificationRecord.findMany({
      where:
        scope === 'OPEN'
          ? { status: 'REQUIRES_REVIEW' }
          : { decision: { not: null }, reviewedAt: { gt: new Date(now.getTime() - 30 * DAY) } },
      orderBy: scope === 'OPEN' ? { startedAt: 'asc' } : { reviewedAt: 'desc' },
      take: 100,
    });
    const cases = await Promise.all(rows.map((r) => this.toCase(r, now)));
    // Privileged access is itself audited (CLAUDE.md §5.4).
    await this.audit.record({
      actorType: 'ADMIN',
      actorUserId: reviewerId,
      action: 'admin.verification_queue_viewed',
      targetType: 'verification',
      metadata: { scope, count: cases.length },
      requestId,
    });
    return cases;
  }

  private async toCase(r: VerificationRecord, now: Date): Promise<VerificationCase> {
    return {
      id: r.id,
      userId: r.userId,
      provider: r.provider,
      providerRef: r.providerRef,
      status: VerificationService.effective(r, now),
      reason: r.reviewReason,
      dobMatches: r.dobMatches,
      selfieVerified: r.selfieVerified,
      resultCode: r.resultCode,
      duplicateOf: r.identityHash
        ? await this.duplicatesOf(this.prisma, r.identityHash, r.userId, now)
        : [],
      startedAt: r.startedAt.toISOString(),
      completedAt: r.completedAt?.toISOString() ?? null,
      decision: r.decision,
      decisionReason: r.decisionReason as ReviewDecisionReason | null,
      reviewedAt: r.reviewedAt?.toISOString() ?? null,
    };
  }

  /** A reviewer's decision. The reason must belong to the decision; nobody reviews their own case. */
  async decide(
    reviewerId: string,
    caseId: string,
    reason: ReviewDecisionReason,
    requestId?: string,
  ): Promise<VerificationCase> {
    const decision = REVIEW_DECISION_REASONS[reason].decision;
    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const r = await tx.verificationRecord.findUnique({ where: { id: caseId } });
      if (!r || r.status !== 'REQUIRES_REVIEW') {
        throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'This case is not awaiting review.');
      }
      if (r.userId === reviewerId) {
        throw new AppError(HttpStatus.FORBIDDEN, 'SELF_REVIEW', 'You cannot review your own case.');
      }
      const { count } = await tx.verificationRecord.updateMany({
        where: { id: caseId, status: 'REQUIRES_REVIEW' },
        data: {
          status: decision === 'APPROVED' ? 'VERIFIED' : 'FAILED',
          decision,
          decisionReason: reason,
          reviewedById: reviewerId,
          reviewedAt: now,
          selfieVerified: decision === 'APPROVED' && r.selfieVerified,
          expiresAt:
            decision === 'APPROVED'
              ? new Date(now.getTime() + this.config.verification.validDays * DAY)
              : r.expiresAt,
        },
      });
      if (count === 0) {
        throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'This case is not awaiting review.');
      }
      await this.notifications.record(tx, [r.userId], 'VERIFICATION_UPDATE', r.id);
      await this.audit.record(
        {
          actorType: 'ADMIN',
          actorUserId: reviewerId,
          action: 'admin.verification_decided',
          targetType: 'verification',
          targetId: caseId,
          metadata: { decision, reason, reviewReason: r.reviewReason ?? null },
          requestId,
        },
        tx,
      );
      return tx.verificationRecord.findUniqueOrThrow({ where: { id: caseId } });
    });
    return this.toCase(updated, now);
  }

  // ─── Lifecycle ─────────────────────────────────────────────────────────────

  /**
   * Leaving matchmaking ends verification: a later rejoin starts from a fresh date of birth, so
   * an old result must not vouch for it. Results already stored remain as history (no evidence).
   */
  async closeForWithdrawal(tx: Db, userId: string): Promise<void> {
    await tx.verificationRecord.updateMany({
      where: { userId, status: { in: ['PENDING', 'VERIFIED', 'REQUIRES_REVIEW'] } },
      data: { status: 'EXPIRED', resultCode: 'WITHDRAWN' },
    });
  }

  /** Maintenance: closes abandoned attempts and lapsed verifications. */
  async expireStale(now = new Date()): Promise<number> {
    const { count } = await this.prisma.verificationRecord.updateMany({
      where: { status: { in: ['PENDING', 'VERIFIED'] }, expiresAt: { lte: now } },
      data: { status: 'EXPIRED' },
    });
    return count;
  }
}
