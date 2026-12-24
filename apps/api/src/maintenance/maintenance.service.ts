import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { ChatActionsService } from '../conversations/chat-actions.service';
import { CheckInsService } from '../conversations/check-ins.service';
import { ProfileDraftsService } from '../circles/profile-drafts.service';
import { PrismaService } from '../prisma/prisma.service';
import { VerificationService } from '../verification/verification.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PlusStatsService } from '../plus/plus-stats.service';

const DAY_MS = 86_400_000;
const CLOSED_UNACCEPTED = ['DECLINED', 'EXPIRED', 'WITHDRAWN'] as const;

export interface MaintenanceResult {
  /** Profiles friends set up (ADR 0055): interest emails sent, shown ones ended, unsent photos deleted. */
  setUps: { digests: number; expired: number; unsent: number };
  invitationsExpired: number;
  nomineesRedacted: number;
  acceptedContactsRedacted: number;
  nominationsDeleted: number;
  otpChallengesPurged: number;
  sessionsPurged: number;
  poolPausesEnded: number;
  trustInvitesPurged: number;
  unjoinedSuggestionsDeleted: number;
  introductionNotesPurged: number;
  closedConversationMessagesPurged: number;
  reportContentPurged: number;
  privacyDetailsPurged: number;
  deletedAccountsPurged: number;
  verificationsExpired: number;
  usedIdentityTokensPurged: number;
  notificationsPurged: number;
  verificationRemindersQueued: number;
  appealDetailsPurged: number;
  feedbackPurged: number;
  checkInsClosed: number;
  messagesDisappeared: number;
  chatMediaPurged: number;
  reportMediaPurged: number;
  helpRequestsPurged: number;
  /** ADR 0065: daily card-view counts after 35 days, past days' best fits after a week. */
  plusStatsPurged: number;
}

/** Pilot feedback ratings are kept for a year, then deleted (ADR 0020). */
const FEEDBACK_RETENTION_DAYS = 365;
/** How long before a verification expires the member is reminded. */
const REVERIFY_NOTICE_DAYS = 30;

/**
 * Idempotent housekeeping and retention (ADR 0012, docs/compliance/data-inventory.md).
 * Safe to run at any frequency; every step is a bounded, set-based update.
 */
@Injectable()
export class MaintenanceService {
  private readonly logger = new Logger(MaintenanceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly verification: VerificationService,
    private readonly notifications: NotificationsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly checkIns: CheckInsService,
    private readonly chat: ChatActionsService,
    private readonly drafts: ProfileDraftsService,
    private readonly plusStats: PlusStatsService,
  ) {}

  async run(now = new Date()): Promise<MaintenanceResult> {
    const { redactAfterDays, deleteAfterDays } = this.config.invitations;
    const redactBefore = new Date(now.getTime() - redactAfterDays * DAY_MS);
    const deleteBefore = new Date(now.getTime() - deleteAfterDays * DAY_MS);

    const expired = await this.prisma.invitation.updateMany({
      where: { status: 'PENDING', expiresAt: { lte: now } },
      data: { status: 'EXPIRED', closedAt: now },
    });

    // People who never consented: remove their details once the invitation has been closed a while.
    const redacted = await this.prisma.nomination.updateMany({
      where: {
        redactedAt: null,
        invitation: {
          is: { status: { in: [...CLOSED_UNACCEPTED] }, closedAt: { lte: redactBefore } },
        },
      },
      data: {
        nomineeNameEncrypted: null,
        contactEncrypted: null,
        messageEncrypted: null,
        redactedAt: now,
      },
    });

    // Accepted: the person now has their own account; the nomination no longer needs their number.
    const acceptedRedacted = await this.prisma.nomination.updateMany({
      where: {
        contactEncrypted: { not: null },
        invitation: { is: { status: 'ACCEPTED', closedAt: { lte: redactBefore } } },
      },
      data: { contactEncrypted: null },
    });

    // Friend suggestions that never reached a nominee who did not join go with the nomination.
    const unjoinedSuggestions = await this.prisma.introductionProposal.deleteMany({
      where: {
        closedAt: { not: null },
        parties: {
          some: {
            userId: null,
            nomination: {
              invitation: {
                is: { status: { in: [...CLOSED_UNACCEPTED] }, closedAt: { lte: deleteBefore } },
              },
            },
          },
        },
      },
    });

    // After the decline cooldown has passed, nothing justifies keeping the row.
    const deleted = await this.prisma.nomination.deleteMany({
      where: {
        invitation: {
          is: { status: { in: [...CLOSED_UNACCEPTED] }, closedAt: { lte: deleteBefore } },
        },
      },
    });

    const otp = await this.prisma.otpChallenge.deleteMany({
      where: { createdAt: { lte: new Date(now.getTime() - DAY_MS) } },
    });
    // Google sign-ins that were never finished (ADR 0029); they expire after 15 minutes.
    await this.prisma.pendingGoogleSignIn.deleteMany({ where: { expiresAt: { lte: now } } });
    // System health (ADR 0076): incidents kept 180 days, hourly failure counts 90.
    await this.prisma.systemIncident.deleteMany({ where: { endedAt: { lte: new Date(now.getTime() - 180 * DAY_MS) } } });
    await this.prisma.systemFailureBucket.deleteMany({ where: { hour: { lte: new Date(now.getTime() - 90 * DAY_MS) } } });
    const sessionCutoff = new Date(now.getTime() - 30 * DAY_MS);
    const sessions = await this.prisma.session.deleteMany({
      where: { OR: [{ revokedAt: { lte: sessionCutoff } }, { expiresAt: { lte: sessionCutoff } }] },
    });

    // A pause is for a chosen number of days; afterwards the participant's opt-in resumes.
    const pausesEnded = await this.prisma.matchmakingPoolSetting.updateMany({
      where: { status: 'PAUSED', pausedUntil: { lte: now } },
      data: { status: 'OPTED_IN', pausedUntil: null, changedAt: now },
    });
    const trustInvites = await this.prisma.trustInvite.deleteMany({
      where: {
        OR: [
          { expiresAt: { lte: sessionCutoff } },
          { acceptedAt: { lte: sessionCutoff } },
          { revokedAt: { lte: sessionCutoff } },
        ],
      },
    });

    // Matchmakers' notes are only needed while an introduction or referral is open.
    const proposalNotes = await this.prisma.introductionProposal.updateMany({
      where: { noteEncrypted: { not: null }, closedAt: { lte: redactBefore } },
      data: { noteEncrypted: null },
    });
    const referralNotes = await this.prisma.networkReferral.updateMany({
      where: { noteEncrypted: { not: null }, closedAt: { lte: redactBefore } },
      data: { noteEncrypted: null },
    });

    const { closedConversationRetentionDays, accountTombstoneDays, privacyDetailsRetentionDays } =
      this.config.safety;
    // ADR 0010: messages in a closed conversation go after the retention period. Reported
    // content survives separately as the report's own copy.
    const closedMessages = await this.prisma.message.deleteMany({
      where: {
        conversation: {
          status: 'CLOSED',
          closedAt: { lte: new Date(now.getTime() - closedConversationRetentionDays * DAY_MS) },
        },
      },
    });
    // Reported content: 12 months unless a documented legal hold applies.
    const reportContent = await this.prisma.report.updateMany({
      where: {
        retainUntil: { lte: now },
        legalHold: false,
        OR: [{ detailsEncrypted: { not: null } }, { evidenceEncrypted: { not: null } }],
      },
      data: { detailsEncrypted: null, evidenceEncrypted: null, evidenceCount: 0 },
    });
    const reportMedia = await this.prisma.reportMedia.deleteMany({
      where: { report: { retainUntil: { lte: now }, legalHold: false } },
    });
    const chatSweep = await this.chat.sweep(now);
    const privacyDetails = await this.prisma.privacyRequest.updateMany({
      where: {
        completedAt: { lte: new Date(now.getTime() - privacyDetailsRetentionDays * DAY_MS) },
        OR: [{ detailsEncrypted: { not: null } }, { responseEncrypted: { not: null } }],
      },
      data: { detailsEncrypted: null, responseEncrypted: null },
    });
    // Deleted accounts: the anonymised record goes once nothing needs to be retained against it.
    const tombstoneCutoff = new Date(now.getTime() - accountTombstoneDays * DAY_MS);
    const purgeable = await this.prisma.user.findMany({
      where: {
        status: 'DELETED',
        deletedAt: { lte: tombstoneCutoff },
        reportsAgainst: { none: { legalHold: true } },
        reportsFiled: { none: { legalHold: true } },
      },
      select: { id: true },
    });
    const deletedAccounts = await this.removeUsers(purgeable.map((u) => u.id));

    // Guest matchmakers (ADR 0030): once none of their nominations or live recommendations
    // remain (nominations go on the invitation retention schedule), the guest record goes too.
    const guests = await this.prisma.user.findMany({
      where: {
        guestAt: { lte: new Date(now.getTime() - 30 * DAY_MS) },
        nominations: { none: {} },
        recommendationsGave: { none: { status: { in: ['PENDING', 'ACCEPTED'] } } },
        sessions: { none: {} },
      },
      select: { id: true },
    });
    await this.removeUsers(guests.map((u) => u.id));

    const result: MaintenanceResult = {
      invitationsExpired: expired.count,
      nomineesRedacted: redacted.count,
      acceptedContactsRedacted: acceptedRedacted.count,
      nominationsDeleted: deleted.count,
      otpChallengesPurged: otp.count,
      sessionsPurged: sessions.count,
      poolPausesEnded: pausesEnded.count,
      trustInvitesPurged: trustInvites.count,
      unjoinedSuggestionsDeleted: unjoinedSuggestions.count,
      checkInsClosed: await this.checkIns.sweep(now),
      setUps: await this.drafts.sweep(now),
      messagesDisappeared: chatSweep.disappeared,
      chatMediaPurged: chatSweep.mediaPurged,
      reportMediaPurged: reportMedia.count,
      introductionNotesPurged: proposalNotes.count + referralNotes.count,
      closedConversationMessagesPurged: closedMessages.count,
      reportContentPurged: reportContent.count,
      privacyDetailsPurged: privacyDetails.count,
      deletedAccountsPurged: deletedAccounts.count,
      verificationsExpired: await this.verification.expireStale(now),
      usedIdentityTokensPurged: (await this.prisma.usedIdentityToken.deleteMany({ where: { expiresAt: { lt: now } } })).count,
      notificationsPurged: (
        await this.prisma.notification.deleteMany({
          where: {
            status: { not: 'PENDING' },
            closedAt: { lt: new Date(now.getTime() - this.config.notify.retentionDays * DAY_MS) },
          },
        })
      ).count,
      verificationRemindersQueued: await this.queueVerificationReminders(now),
      // Appeal statements follow the report retention period after the decision.
      appealDetailsPurged: (
        await this.prisma.safetyAppeal.updateMany({
          where: {
            detailsEncrypted: { not: null },
            decidedAt: {
              lte: new Date(now.getTime() - this.config.safety.reportRetentionDays * DAY_MS),
            },
          },
          data: { detailsEncrypted: null },
        })
      ).count,
      feedbackPurged: (
        await this.prisma.feedback.deleteMany({
          where: { createdAt: { lt: new Date(now.getTime() - FEEDBACK_RETENTION_DAYS * DAY_MS) } },
        })
      ).count,
      // ADR 0053: closed help requests, a while after closing.
      helpRequestsPurged: (
        await this.prisma.helpRequest.deleteMany({
          where: { status: 'CLOSED', closedAt: { lt: new Date(now.getTime() - this.config.safety.helpRetentionDays * DAY_MS) } },
        })
      ).count,
      plusStatsPurged: await this.plusStats.purge(now),
    };
    this.logger.log(result, 'Maintenance run complete');
    return result;
  }

  /**
   * One discreet reminder per verified record, 30 days before it expires, unless the person has
   * already started again. Never repeated for the same record, whatever happened to the first.
   */
  private async queueVerificationReminders(now: Date): Promise<number> {
    const due = await this.prisma.verificationRecord.findMany({
      where: {
        status: 'VERIFIED',
        expiresAt: { gt: now, lte: new Date(now.getTime() + REVERIFY_NOTICE_DAYS * DAY_MS) },
        user: { status: 'ACTIVE' },
      },
      select: { id: true, userId: true, startedAt: true },
      take: 500,
    });
    let queued = 0;
    for (const r of due) {
      const [newer, reminded] = await Promise.all([
        this.prisma.verificationRecord.count({
          where: { userId: r.userId, startedAt: { gt: r.startedAt } },
        }),
        this.prisma.notification.count({
          where: { userId: r.userId, kind: 'VERIFICATION_EXPIRING', refId: r.id },
        }),
      ]);
      if (newer || reminded) continue;
      await this.notifications.record(this.prisma, [r.userId], 'VERIFICATION_EXPIRING', r.id);
      queued++;
    }
    return queued;
  }

  /**
   * Hard-deletes user rows. Trust links they accepted are used up and only record who accepted
   * them, so they go first (the "accepted" pair check forbids clearing just the acceptor).
   */
  private async removeUsers(ids: string[]): Promise<{ count: number }> {
    if (ids.length === 0) return { count: 0 };
    return this.prisma.$transaction(async (tx) => {
      await tx.trustInvite.deleteMany({ where: { acceptedById: { in: ids } } });
      return tx.user.deleteMany({ where: { id: { in: ids } } });
    });
  }
}
