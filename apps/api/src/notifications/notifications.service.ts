import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Notification, NotificationKind, NotificationOutcome } from '@prisma/client';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  inQuietHours,
  lagosDayStart,
  nextLagosHour,
  NOTIFICATION_CATEGORY,
  NOTIFICATION_PUSH,
  notificationEmail,
  notificationSmsText,
  type NotificationPreferencesView,
} from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { CryptoService } from '../crypto/crypto.service';
import { MetricsService } from '../observability/metrics.service';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';
import { SMS_PROVIDER, type SmsProvider } from '../sms/sms-provider';
import { EMAIL_PROVIDER, type EmailProvider } from '../email/email-provider';
import { PausesService } from '../operations/pauses.service';
import { PUSH_PROVIDER, type PushProvider } from '../push/push-provider';
import { PushDevicesService } from '../push/push-devices.service';

const MINUTE = 60_000;
const BATCH = 50;
const CLAIM_MS = 2 * MINUTE;

type Decision =
  | { kind: 'send' }
  | { kind: 'close'; outcome: NotificationOutcome }
  | { kind: 'defer'; until: Date };

export interface SweepResult {
  claimed: number;
  sent: number;
  closed: number;
  deferred: number;
  failed: number;
}

/**
 * Discreet out-of-app nudges (ADR 0019), as a transactional outbox:
 *
 * - `record()` writes a row in the same transaction as the event. Nothing is sent from a request.
 * - `sweep()` runs every minute. It claims due rows and re-checks everything at send time:
 *   account, choices, relevance, quiet hours, spacing and daily cap. It then sends one generic
 *   text, whatever the row is about.
 *
 * Rows hold a kind and a reference id only.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly realtime: RealtimeService,
    private readonly metrics: MetricsService,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly pauses: PausesService,
    @Inject(PUSH_PROVIDER) private readonly push: PushProvider,
    private readonly pushDevices: PushDevicesService,
  ) {}

  // ─── Recording (inside the caller's transaction) ──────────────────────────

  /**
   * Queues a nudge for each user. A pending nudge of the same kind about the same thing is not
   * duplicated. Never throws for an unknown or deleted user; the sweep closes those rows.
   */
  async record(db: Db, userIds: string[], kind: NotificationKind, refId?: string): Promise<void> {
    const delay =
      kind === 'NEW_MESSAGE'
        ? this.config.notify.messageDelayMinutes
        : this.config.notify.delayMinutes;
    const dueAt = new Date(Date.now() + delay * MINUTE);
    // A profile shown before its owner joined (ADR 0055) gets only the daily interest email.
    const hosted = new Set(
      (await db.user.findMany({ where: { id: { in: [...new Set(userIds)] }, hostedAt: { not: null } }, select: { id: true } })).map((u) => u.id),
    );
    for (const userId of new Set(userIds)) {
      if (hosted.has(userId)) continue;
      const pending = await db.notification.findFirst({
        where: { userId, kind, refId: refId ?? null, status: 'PENDING' },
        select: { id: true },
      });
      if (!pending) await db.notification.create({ data: { userId, kind, refId, dueAt } });
    }
  }

  // ─── Member choices ───────────────────────────────────────────────────────

  async preferences(userId: string): Promise<NotificationPreferencesView> {
    const p = await this.prisma.notificationPreference.findUnique({ where: { userId } });
    return p
      ? {
          introductions: p.introductions,
          messages: p.messages,
          account: p.account,
          quietHours: p.quietHours,
        }
      : { ...DEFAULT_NOTIFICATION_PREFERENCES };
  }

  async setPreferences(
    userId: string,
    prefs: NotificationPreferencesView,
  ): Promise<NotificationPreferencesView> {
    await this.prisma.notificationPreference.upsert({
      where: { userId },
      create: { userId, ...prefs },
      update: prefs,
    });
    return this.preferences(userId);
  }

  // ─── Sending ──────────────────────────────────────────────────────────────

  /** Claims and processes due nudges. Safe to run on several instances at once. */
  async sweep(now = new Date()): Promise<SweepResult> {
    // ADR 0020: while text alerts are paused, nothing is claimed; due rows wait and are re-checked
    // (relevance, seen, quiet hours, caps) when sending resumes.
    if (await this.pauses.isPaused('TEXT_ALERTS')) {
      return { claimed: 0, sent: 0, closed: 0, deferred: 0, failed: 0 };
    }
    const ids = await this.prisma.$queryRaw<{ id: string }[]>`
      UPDATE "notifications" SET "locked_until" = ${new Date(now.getTime() + CLAIM_MS)}
      WHERE "id" IN (
        SELECT "id" FROM "notifications"
        WHERE "status" = 'PENDING' AND "due_at" <= ${now}
          AND ("locked_until" IS NULL OR "locked_until" < ${now})
        ORDER BY "due_at" ASC
        LIMIT ${BATCH}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING "id"`;
    const result: SweepResult = { claimed: ids.length, sent: 0, closed: 0, deferred: 0, failed: 0 };
    if (!ids.length) return result;

    const rows = await this.prisma.notification.findMany({
      where: { id: { in: ids.map((r) => r.id) } },
      orderBy: { dueAt: 'asc' },
    });
    for (const n of rows) {
      try {
        const outcome = await this.process(n, now);
        result[outcome]++;
      } catch (err) {
        // Never leave a row claimed because of an unexpected error; retry it later.
        this.logger.error({ notificationId: n.id, err: (err as Error).name }, 'Nudge failed');
        await this.retryOrFail(n, now);
        result.failed++;
      }
    }
    return result;
  }

  private async process(n: Notification, now: Date): Promise<'sent' | 'closed' | 'deferred'> {
    const decision = await this.decide(n, now);
    if (decision.kind === 'close') {
      await this.close(n, 'SKIPPED', decision.outcome, now);
      return 'closed';
    }
    if (decision.kind === 'defer') {
      await this.prisma.notification.update({
        where: { id: n.id },
        data: { dueAt: decision.until, lockedUntil: null },
      });
      return 'deferred';
    }

    // Push first when the person has the app on a signed-in phone (ADR 0026): it's free and
    // lands where they already are. Same generic words; email remains the fallback.
    if (await this.sendPush(n.userId, now)) {
      await this.close(n, 'SENT', 'SENT', now);
      return 'sent';
    }

    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: n.userId },
      select: { phoneEncrypted: true, emailEncrypted: true },
    });
    try {
      // Email first: it costs nothing per message (ADR 0023). SMS only for phone-only accounts.
      if (user.emailEncrypted) {
        await this.email.send({
          to: this.crypto.decrypt(user.emailEncrypted),
          tag: 'update',
          ...notificationEmail(this.config.webBaseUrl),
        });
      } else if (user.phoneEncrypted && !this.config.sms.enabled) {
        // A phone-only account while SMS is off (ADR 0024): nothing can reach them out of app.
        // Closed truthfully as undelivered; the update is still waiting in the app.
        await this.close(n, 'FAILED', 'DELIVERY_FAILED', now);
        return 'closed';
      } else if (user.phoneEncrypted) {
        await this.sms.send({
          to: this.crypto.decrypt(user.phoneEncrypted),
          body: notificationSmsText(this.config.webBaseUrl),
        });
      } else {
        throw new Error('No contact on account');
      }
    } catch {
      // Never pretend it was sent (CLAUDE.md §15): retry with backoff, then give up visibly.
      return (await this.retryOrFail(n, now)) ? 'deferred' : 'closed';
    }
    await this.close(n, 'SENT', 'SENT', now);
    return 'sent';
  }

  /** True if at least one phone accepted the push. Provider errors fall back to email. */
  private async sendPush(userId: string, now: Date): Promise<boolean> {
    if (!this.config.push.enabled) return false;
    const targets = await this.pushDevices.targets(userId, now);
    if (!targets.length) return false;
    try {
      const res = await this.push.send(targets, NOTIFICATION_PUSH);
      await this.pushDevices.remove(res.invalid);
      return res.delivered.length > 0;
    } catch {
      this.logger.warn({ provider: this.push.name }, 'Push failed; falling back to email');
      return false;
    }
  }

  /** Every check, in order. Exposed through `process` only. */
  private async decide(n: Notification, now: Date): Promise<Decision> {
    const user = await this.prisma.user.findUnique({
      where: { id: n.userId },
      select: { status: true, phoneVerifiedAt: true, emailVerifiedAt: true },
    });
    if (!user || user.status !== 'ACTIVE' || (!user.phoneVerifiedAt && !user.emailVerifiedAt)) {
      return { kind: 'close', outcome: 'ACCOUNT_UNAVAILABLE' };
    }
    const prefs = await this.preferences(n.userId);
    if (!prefs[NOTIFICATION_CATEGORY[n.kind]]) return { kind: 'close', outcome: 'OPTED_OUT' };
    if (!(await this.stillRelevant(n))) return { kind: 'close', outcome: 'NOT_RELEVANT' };
    if (await this.seenSince(n)) return { kind: 'close', outcome: 'SEEN' };

    // Every nudge says the same thing, so one sent after this event already covers it.
    const covered = await this.prisma.notification.count({
      where: { userId: n.userId, status: 'SENT', sentAt: { gte: n.createdAt } },
    });
    if (covered) return { kind: 'close', outcome: 'COALESCED' };

    const {
      quietStartHour: qs,
      quietEndHour: qe,
      minIntervalMinutes,
      dailyMax,
    } = this.config.notify;
    if (prefs.quietHours && inQuietHours(now, qs, qe)) {
      return { kind: 'defer', until: nextLagosHour(now, qe) };
    }
    const last = await this.prisma.notification.findFirst({
      where: { userId: n.userId, status: 'SENT' },
      orderBy: { sentAt: 'desc' },
      select: { sentAt: true },
    });
    const spacedUntil =
      last?.sentAt && new Date(last.sentAt.getTime() + minIntervalMinutes * MINUTE);
    if (spacedUntil && spacedUntil > now) return { kind: 'defer', until: spacedUntil };

    const today = await this.prisma.notification.count({
      where: { userId: n.userId, status: 'SENT', sentAt: { gte: lagosDayStart(now) } },
    });
    if (today >= dailyMax) {
      // Tomorrow, after quiet hours end.
      return { kind: 'defer', until: nextLagosHour(now, qe) };
    }
    return { kind: 'send' };
  }

  /** Is the thing this nudge is about still waiting for the person? */
  private async stillRelevant(n: Notification): Promise<boolean> {
    if (!n.refId) return false;
    switch (n.kind) {
      case 'INTRODUCTION_WAITING':
        return (
          (await this.prisma.introductionParty.count({
            where: {
              proposalId: n.refId,
              userId: n.userId,
              response: 'PENDING',
              proposal: { status: 'AWAITING_RESPONSES', expiresAt: { gt: new Date() } },
            },
          })) > 0
        );
      case 'INTRODUCTION_CONFIRMED':
        return (
          (await this.prisma.introductionProposal.count({
            where: { id: n.refId, status: 'CONFIRMED', parties: { some: { userId: n.userId } } },
          })) > 0
        );
      case 'NEW_MESSAGE': {
        const me = await this.prisma.conversationMember.findFirst({
          where: { conversationId: n.refId, userId: n.userId, conversation: { status: 'OPEN' } },
          select: { lastReadAt: true },
        });
        if (!me) return false;
        const unread = await this.prisma.message.count({
          where: {
            conversationId: n.refId,
            senderId: { not: n.userId },
            ...(me.lastReadAt ? { createdAt: { gt: me.lastReadAt } } : {}),
          },
        });
        // Reading along in the app right now needs no text.
        return unread > 0 && !(await this.realtime.isOnline(n.userId));
      }
      case 'VERIFICATION_UPDATE':
        return (
          (await this.prisma.verificationRecord.count({
            where: { id: n.refId, userId: n.userId, status: { in: ['VERIFIED', 'FAILED'] } },
          })) > 0
        );
      case 'RECOMMENDATION_WAITING':
        return (
          (await this.prisma.recommendation.count({
            where: { id: n.refId, participantId: n.userId, status: 'PENDING' },
          })) > 0
        );
      case 'INTEREST_RECEIVED':
        return (
          (await this.prisma.interest.count({
            where: { id: n.refId, toId: n.userId, status: 'PENDING', expiresAt: { gt: new Date() } },
          })) > 0
        );
      case 'CIRCLE_UPDATE':
        return true;
      case 'SUPPORT_REPLY':
        return (
          (await this.prisma.helpRequest.count({ where: { id: n.refId, userId: n.userId, status: 'ANSWERED' } })) > 0
        );
      case 'CHECK_IN_REQUEST':
        return (
          (await this.prisma.checkInInvite.count({
            where: {
              conversationId: n.refId,
              userId: n.userId,
              status: 'PENDING',
              conversation: { status: 'OPEN', expiresAt: { gt: new Date() } },
            },
          })) > 0
        );
      case 'HELP_REQUESTED':
        return (
          (await this.prisma.networkReferral.count({
            where: { id: n.refId, recipientId: n.userId, status: 'EXPLORING' },
          })) > 0
        );
      case 'VERIFICATION_EXPIRING': {
        const record = await this.prisma.verificationRecord.findFirst({
          where: {
            id: n.refId,
            userId: n.userId,
            status: 'VERIFIED',
            expiresAt: { gt: new Date() },
          },
          select: { startedAt: true },
        });
        if (!record) return false;
        // Already started again: nothing to remind about.
        return (
          (await this.prisma.verificationRecord.count({
            where: { userId: n.userId, startedAt: { gt: record.startedAt } },
          })) === 0
        );
      }
      case 'APPEAL_DECIDED':
        return (
          (await this.prisma.safetyAppeal.count({
            where: {
              id: n.refId,
              userId: n.userId,
              status: 'DECISION_REVERSED',
              user: { status: 'ACTIVE' },
            },
          })) > 0
        );
    }
  }

  /**
   * The person used the app after the event: they have had the chance to see it. Sessions record
   * activity at most every five minutes, so this is a best-effort check. Messages rely on
   * read state and live connections instead.
   */
  private async seenSince(n: Notification): Promise<boolean> {
    if (n.kind === 'NEW_MESSAGE') return false;
    return (
      (await this.prisma.session.count({
        where: { userId: n.userId, revokedAt: null, lastSeenAt: { gt: n.createdAt } },
      })) > 0
    );
  }

  /** Returns true if it will be retried, false if it has now failed for good. */
  private async retryOrFail(n: Notification, now: Date): Promise<boolean> {
    const attempts = n.attempts + 1;
    if (attempts >= this.config.notify.maxAttempts) {
      await this.prisma.notification.update({
        where: { id: n.id },
        data: { attempts },
      });
      await this.close(n, 'FAILED', 'DELIVERY_FAILED', now);
      return false;
    }
    await this.prisma.notification.update({
      where: { id: n.id },
      data: {
        attempts,
        lockedUntil: null,
        dueAt: new Date(now.getTime() + 2 ** attempts * MINUTE),
      },
    });
    return true;
  }

  private async close(
    n: Notification,
    status: 'SENT' | 'SKIPPED' | 'FAILED',
    outcome: NotificationOutcome,
    now: Date,
  ) {
    await this.prisma.notification.update({
      where: { id: n.id },
      data: {
        status,
        outcome,
        closedAt: now,
        lockedUntil: null,
        ...(status === 'SENT' ? { sentAt: now } : {}),
      },
    });
    this.metrics.notifications.inc({ kind: n.kind, outcome });
  }
}
