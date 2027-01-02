import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ConsentType, type PrivacyRequest, type PrivacyRequestStatus } from '@prisma/client';
import {
  DELETE_ACCOUNT_CONFIRMATION,
  isEmailContact,
  maskEmail,
  maskPhone,
  type PrivacyRequestAdminView,
  type PrivacyRequestView,
  type WithdrawableConsent,
} from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { AuditService } from '../audit/audit.service';
import { ConsentService } from '../consent/consent.service';
import { CryptoService } from '../crypto/crypto.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { conversationState, ConversationsService } from '../conversations/conversations.service';
import { MatchingService } from '../matching/matching.service';
import { ParticipantsService } from '../participants/participants.service';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';
import { AppleTokensService } from '../auth/apple/apple-tokens.service';

const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");

/**
 * Data-subject rights (CLAUDE.md §11, NDPA 2023): a self-serve copy of your data, requests for
 * correction or objection handled by support, consent withdrawal, and self-serve account deletion
 * that removes personal data at once and leaves only an anonymised record for the legally
 * retained items (consent evidence, safety reports) until it is purged.
 */

const maskContact = (c: string) => (isEmailContact(c) ? maskEmail(c) : maskPhone(c));

@Injectable()
export class PrivacyService {
  private readonly ledger = new Logger('DeletionLedger');

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly consent: ConsentService,
    private readonly conversations: ConversationsService,
    private readonly matching: MatchingService,
    private readonly participants: ParticipantsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly realtime: RealtimeService,
    private readonly appleTokens: AppleTokensService,
  ) {}

  private dec(v: string | null | undefined): string | null {
    return v ? this.crypto.decrypt(v) : null;
  }

  private log(db: Db, userId: string, action: string, targetId?: string, requestId?: string) {
    return this.audit.record(
      {
        actorType: 'USER',
        actorUserId: userId,
        action,
        targetType: 'privacy_request',
        targetId,
        requestId,
      },
      db,
    );
  }

  // ─── Requests ─────────────────────────────────────────────────────────────

  toView(r: PrivacyRequest): PrivacyRequestView {
    return {
      id: r.id,
      type: r.type,
      status: r.status,
      details: this.dec(r.detailsEncrypted),
      response: this.dec(r.responseEncrypted),
      createdAt: r.createdAt.toISOString(),
      completedAt: r.completedAt?.toISOString() ?? null,
    };
  }

  async requests(userId: string): Promise<PrivacyRequestView[]> {
    const rows = await this.prisma.privacyRequest.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map((r) => this.toView(r));
  }

  /** Correction and objection need a person; access and deletion are self-serve. */
  async createRequest(
    userId: string,
    dto: { type: 'CORRECTION' | 'OBJECTION'; details: string },
    requestId?: string,
  ): Promise<PrivacyRequestView[]> {
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `privacy:${userId}`);
      const open = await tx.privacyRequest.count({
        where: { userId, status: { in: ['RECEIVED', 'IN_PROGRESS'] } },
      });
      if (open >= 5) {
        throw new AppError(
          HttpStatus.TOO_MANY_REQUESTS,
          'PRIVACY_REQUEST_LIMIT',
          'You already have several open requests. We will reply to those first.',
        );
      }
      const r = await tx.privacyRequest.create({
        data: { userId, type: dto.type, detailsEncrypted: this.crypto.encrypt(dto.details.trim()) },
      });
      await this.log(tx, userId, `privacy.${dto.type.toLowerCase()}_requested`, r.id, requestId);
    });
    return this.requests(userId);
  }

  async withdrawConsent(userId: string, type: WithdrawableConsent, requestId?: string) {
    await this.prisma.$transaction((tx) => this.consent.withdraw(tx, userId, [type], requestId));
    return this.consent.list(userId);
  }

  // ─── Access: a copy of your data ──────────────────────────────────────────

  async exportData(userId: string, requestId?: string) {
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        roles: true,
        sessions: { where: { revokedAt: null } },
        verifications: { orderBy: { startedAt: 'asc' } },
        recommendationsGot: { include: { recommender: { select: { preferredName: true } } } },
        recommendationsGave: { include: { participant: { select: { preferredName: true } } } },
        trustedMatchmakers: { include: { matchmaker: { select: { preferredName: true } } } },
        trustedBy: { include: { participant: { select: { preferredName: true } } } },
        nominations: { include: { invitation: true, draft: { select: { shownAt: true, closedAt: true, claimedAt: true } } } },
        introductionParties: {
          include: {
            proposal: {
              include: {
                parties: { include: { user: { select: { preferredName: true } } } },
              },
            },
          },
        },
        conversations: {
          include: {
            conversation: { include: { messages: { orderBy: { createdAt: 'asc' } } } },
          },
        },
        blocksMade: true,
        reportsFiled: true,
        referralsSent: true,
        referralsReceived: true,
        safetyIncidents: true,
        privacyRequests: true,
        notificationPrefs: true,
        notifications: { orderBy: { createdAt: 'desc' }, take: 500 },
        appeals: { orderBy: { createdAt: 'desc' } },
        feedback: { orderBy: { createdAt: 'desc' } },
      },
    });
    const participation = await this.participants.view(userId);
    const data = {
      generatedAt: new Date().toISOString(),
      notice:
        'This is the personal data MyAlárinà holds about you. Reports other people made about you ' +
        'are not included, to protect them; safety decisions about you are. Keep this file private.',
      account: {
        preferredName: u.preferredName,
        phone: u.phoneEncrypted ? this.crypto.decrypt(u.phoneEncrypted) : null,
        phoneVerifiedAt: u.phoneVerifiedAt?.toISOString() ?? null,
        email: u.emailEncrypted ? this.crypto.decrypt(u.emailEncrypted) : null,
        emailVerifiedAt: u.emailVerifiedAt?.toISOString() ?? null,
        status: u.status,
        createdAt: u.createdAt.toISOString(),
        roles: u.roles.map((r) => r.role),
        // ADR 0072: your own Love profile answers, and the extra Interested you've earned (ADR 0071).
        loveProfile: u.loveProfile ?? null,
        bonusInterests: u.bonusInterests,
      },
      devices: u.sessions.map((s) => ({
        device: s.deviceLabel,
        signedInAt: s.createdAt.toISOString(),
        lastActiveAt: s.lastSeenAt.toISOString(),
      })),
      consents: await this.consent.list(userId),
      textAlerts: {
        choices: u.notificationPrefs
          ? {
              introductions: u.notificationPrefs.introductions,
              messages: u.notificationPrefs.messages,
              account: u.notificationPrefs.account,
              quietHours: u.notificationPrefs.quietHours,
            }
          : 'defaults',
        history: u.notifications.map((n) => ({
          about: n.kind,
          status: n.status,
          outcome: n.outcome,
          createdAt: n.createdAt.toISOString(),
          sentAt: n.sentAt?.toISOString() ?? null,
        })),
      },
      participation,
      appeals: u.appeals.map((a) => ({
        whatYouWrote: a.detailsEncrypted ? this.crypto.decrypt(a.detailsEncrypted) : null,
        status: a.status,
        appealedAt: a.createdAt.toISOString(),
        decidedAt: a.decidedAt?.toISOString() ?? null,
      })),
      feedback: u.feedback.map((f) => ({
        topic: f.topic,
        rating: f.rating,
        createdAt: f.createdAt.toISOString(),
      })),
      identityVerification: u.verifications.map((v) => ({
        provider: v.provider,
        status: v.status,
        selfieVerified: v.selfieVerified,
        startedAt: v.startedAt.toISOString(),
      })),
      recommendationsAboutYou: u.recommendationsGot.map((r) => ({
        // Withheld when the recommender chose not to be named to you.
        from: r.hideRecommender ? null : r.recommender.preferredName,
        relationship: r.relationship,
        acquaintance: r.acquaintance,
        note: this.dec(r.noteEncrypted),
        confirms: r.confirms,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
      })),
      recommendationsYouWrote: u.recommendationsGave.map((r) => ({
        about: r.participant.preferredName,
        relationship: r.relationship,
        note: this.dec(r.noteEncrypted),
        confirms: r.confirms,
        createdAt: r.createdAt.toISOString(),
      })),
      trustedCircle: u.trustedMatchmakers.map((t) => ({
        name: t.matchmaker.preferredName,
        permission: t.permission,
        status: t.status,
      })),
      trustedBy: u.trustedBy.map((t) => ({
        name: t.participant.preferredName,
        permission: t.permission,
        status: t.status,
      })),
      nominationsYouMade: u.nominations.map((n) => {
        // A friend set-up's details go on a "no" (ADR 0055): unnamed until a yes, so a gap never says so.
        const unnamed = !!n.draft && !n.draft.claimedAt && (!n.draft.shownAt || !!n.draft.closedAt);
        return {
          name: unnamed ? null : this.dec(n.nomineeNameEncrypted),
          contact: !unnamed && n.contactEncrypted ? maskContact(this.crypto.decrypt(n.contactEncrypted)) : null,
          relationship: n.relationship,
          message: unnamed ? null : this.dec(n.messageEncrypted),
          createdAt: n.createdAt.toISOString(),
          // Whether they joined is theirs to share; only "closed" or "open" is shown.
          invitation: n.invitation ? (unnamed ? (n.invitation.expiresAt > new Date() ? 'OPEN' : 'CLOSED') : n.invitation.status === 'PENDING' ? 'OPEN' : 'CLOSED') : null,
        };
      }),
      introductions: u.introductionParties
        .filter((x) => x.proposal.status !== 'QUEUED')
        .map((x) => {
          const other = x.proposal.parties.find((o) => o.userId && o.userId !== userId);
          return {
            suggestedAt: (x.proposal.activatedAt ?? x.proposal.createdAt).toISOString(),
            yourResponse: x.response,
            respondedAt: x.respondedAt?.toISOString() ?? null,
            introduced: Boolean(x.proposal.confirmedAt),
            // A name only where it was disclosed to you on mutual approval.
            with: x.proposal.confirmedAt ? (other?.user?.preferredName ?? null) : null,
          };
        }),
      conversations: u.conversations.map(({ conversation: c }) => {
        const hidden = conversationState(c) === 'UNAVAILABLE';
        return {
          startedAt: c.createdAt.toISOString(),
          status: conversationState(c),
          messages: c.messages
            .filter((m) => (!hidden || m.senderId === userId) && (!m.expiresAt || m.expiresAt > new Date()))
            .map((m) => ({
              from: m.senderId === userId ? 'you' : 'them',
              kind: m.kind,
              // ADR 0052: photos, videos and voice notes are listed, not included (view-once ones
              // are gone once opened); deleted messages say so.
              text: m.deletedAt ? '[deleted]' : m.kind === 'TEXT' ? this.crypto.decrypt(m.bodyEncrypted) : m.kind === 'TIMER' ? `[disappearing messages: ${this.crypto.decrypt(m.bodyEncrypted)}s]` : `[${m.kind.toLowerCase()}]`,
              sentAt: m.createdAt.toISOString(),
            })),
        };
      }),
      blocks: u.blocksMade.map((b) => ({ createdAt: b.createdAt.toISOString() })),
      reportsYouMade: u.reportsFiled.map((r) => ({
        category: r.category,
        details: this.dec(r.detailsEncrypted),
        status: r.status === 'RESOLVED' ? 'REVIEWED' : 'RECEIVED',
        createdAt: r.createdAt.toISOString(),
      })),
      referrals: {
        sent: u.referralsSent.map((r) => ({
          kind: r.kind,
          status: r.status,
          note: this.dec(r.noteEncrypted),
          createdAt: r.createdAt.toISOString(),
        })),
        received: u.referralsReceived.map((r) => ({
          kind: r.kind,
          status: r.status,
          createdAt: r.createdAt.toISOString(),
        })),
      },
      safetyDecisionsAboutYou: u.safetyIncidents.map((i) => ({
        action: i.action,
        reason: i.reasonCode,
        date: i.createdAt.toISOString(),
      })),
      privacyRequests: u.privacyRequests.map((r) => this.toView(r)),
    };
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.privacyRequest.create({
        data: { userId, type: 'ACCESS', status: 'COMPLETED', completedAt: new Date() },
      });
      await this.log(tx, userId, 'privacy.export_downloaded', r.id, requestId);
    });
    return data;
  }

  // ─── Deletion ─────────────────────────────────────────────────────────────

  /**
   * Deletes the caller's account now (ADR 0016). Requires a recent sign-in and a typed
   * confirmation. Personal data goes immediately; consent evidence and safety reports are kept
   * against an anonymised record until their retention ends (ADR 0010: 12 months for reports).
   */
  async deleteAccount(
    userId: string,
    sessionId: string,
    confirmation: string,
    requestId?: string,
  ): Promise<void> {
    if (confirmation.trim().toUpperCase() !== DELETE_ACCOUNT_CONFIRMATION) {
      throw new AppError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'CONFIRMATION_MISMATCH',
        `Type ${DELETE_ACCOUNT_CONFIRMATION} to confirm.`,
      );
    }
    const session = await this.prisma.session.findUniqueOrThrow({ where: { id: sessionId } });
    if (Date.now() - session.createdAt.getTime() > this.config.safety.reauthMinutes * 60_000) {
      throw new AppError(
        HttpStatus.FORBIDDEN,
        'REAUTH_REQUIRED',
        'For your security, please sign in again before deleting your account.',
      );
    }
    await this.erase(userId, 'member', requestId);
  }

  /**
   * The deletion itself, shared by self-serve deletion and the post-restore replay
   * (docs/operations/restore.md). Idempotent: an account already deleted is left alone and
   * `false` is returned. After commit it writes one `account.deleted` line to the application log
   * — the deletion ledger that survives a database restore. The line carries the account id only.
   */
  async erase(
    userId: string,
    source: 'member' | 'restore_replay',
    requestId?: string,
  ): Promise<boolean> {
    const existing = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { status: true, appleSubHash: true },
    });
    if (!existing || existing.status === 'DELETED') return false;

    // Leaving matchmaking first deletes the matching data through the normal, tested path.
    try {
      await this.participants.withdraw(userId, requestId);
    } catch (e) {
      if (!(e instanceof AppError && e.code === 'PARTICIPATION_NOT_STARTED')) throw e;
    }

    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `participant:${userId}`);
      const now = new Date();
      // Introductions and conversations: the other person sees "This conversation has ended."
      await this.matching.closeOpenFor(tx, userId);
      await this.conversations.closeForUser(tx, userId, 'ACCOUNT_DELETED');
      await tx.message.deleteMany({ where: { senderId: userId } });
      await this.matching.revokeReferralsAbout(tx, userId);
      await tx.networkReferral.updateMany({
        where: {
          OR: [{ referrerId: userId }, { recipientId: userId }],
          status: { in: ['PENDING', 'EXPLORING'] },
        },
        data: { status: 'REVOKED', closedAt: now, tokenHash: null },
      });
      // Suggestions waiting on someone this person nominated go with the nomination.
      await tx.introductionProposal.deleteMany({
        where: { parties: { some: { userId: null, nomination: { nominatorId: userId } } } },
      });
      await tx.nomination.deleteMany({ where: { nominatorId: userId } });
      await tx.trustedCircleMember.deleteMany({
        where: { OR: [{ participantId: userId }, { matchmakerId: userId }] },
      });
      await tx.trustInvite.deleteMany({ where: { participantId: userId } });
      await tx.recommendation.deleteMany({
        where: { OR: [{ participantId: userId }, { recommenderId: userId }] },
      });
      await tx.verificationRecord.deleteMany({ where: { userId } });
      await tx.block.deleteMany({ where: { OR: [{ blockerId: userId }, { blockedId: userId }] } });
      await tx.participantProfile.deleteMany({ where: { userId } });
      await tx.privacyRequest.updateMany({
        where: { userId, status: { in: ['RECEIVED', 'IN_PROGRESS'] } },
        data: { status: 'COMPLETED', completedAt: now, detailsEncrypted: null },
      });
      await this.consent.withdraw(tx, userId, Object.values(ConsentType), requestId);
      await tx.notification.deleteMany({ where: { userId } });
      await tx.notificationPreference.deleteMany({ where: { userId } });
      await tx.feedback.deleteMany({ where: { userId } });
      // The appeal's outcome stays with the safety decision it concerns; their own words go.
      await tx.safetyAppeal.updateMany({ where: { userId }, data: { detailsEncrypted: null } });
      await tx.userRole.deleteMany({ where: { userId } });
      await tx.session.deleteMany({ where: { userId } });
      await tx.user.update({
        where: { id: userId },
        data: {
          status: 'DELETED',
          deletedAt: now,
          // A fresh, unguessable value frees the phone number to register again later
          // (and keeps the "has a contact" check satisfied). The email is removed outright.
          phoneHash: `deleted:${this.crypto.randomToken(16)}`,
          phoneEncrypted: 'deleted',
          phoneVerifiedAt: null,
          emailHash: null,
          emailEncrypted: null,
          emailVerifiedAt: null,
          preferredName: null,
          googleSubHash: null,
          appleSubHash: null,
        },
      });
      const r = await tx.privacyRequest.create({
        data: { userId, type: 'DELETION', status: 'COMPLETED', completedAt: now },
      });
      await this.audit.record(
        {
          actorType: source === 'member' ? 'USER' : 'SYSTEM',
          actorUserId: source === 'member' ? userId : undefined,
          action: 'account.deleted',
          targetType: 'user',
          targetId: userId,
          metadata: { source, privacyRequestId: r.id },
          requestId,
        },
        tx,
      );
    });
    this.ledger.log({ event: 'account.deleted', userId, source }, 'Deletion ledger');
    // App Store guideline 5.1.1(v): Sign in with Apple is revoked with the account.
    await this.appleTokens.revoke(existing.appleSubHash);
    this.realtime.disconnectUser(userId);
    await this.realtime.userConversationsChanged(userId);
    return true;
  }

  // ─── Support queue (SUPPORT_AGENT) ────────────────────────────────────────

  async adminList(
    agentId: string,
    open: boolean,
    requestId?: string,
  ): Promise<PrivacyRequestAdminView[]> {
    const rows = await this.prisma.privacyRequest.findMany({
      where: {
        type: { in: ['CORRECTION', 'OBJECTION'] },
        status: open ? { in: ['RECEIVED', 'IN_PROGRESS'] } : { in: ['COMPLETED', 'REJECTED'] },
      },
      include: {
        user: {
          select: { preferredName: true, phoneEncrypted: true, emailEncrypted: true, status: true },
        },
      },
      orderBy: { createdAt: open ? 'asc' : 'desc' },
      take: 100,
    });
    await this.audit.record({
      actorType: 'ADMIN',
      actorUserId: agentId,
      action: 'privacy.queue_viewed',
      metadata: { count: rows.length, open },
      requestId,
    });
    return rows.map((r) => ({
      ...this.toView(r),
      requesterName: r.user.status === 'DELETED' ? null : r.user.preferredName,
      requesterPhoneMasked:
        r.user.status === 'DELETED'
          ? '—'
          : r.user.emailEncrypted
            ? maskEmail(this.crypto.decrypt(r.user.emailEncrypted))
            : r.user.phoneEncrypted
              ? maskPhone(this.crypto.decrypt(r.user.phoneEncrypted))
              : '—',
    }));
  }

  async adminUpdate(
    agentId: string,
    id: string,
    dto: { status: PrivacyRequestStatus; response?: string },
    requestId?: string,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.privacyRequest.findFirst({
        where: { id, type: { in: ['CORRECTION', 'OBJECTION'] } },
      });
      if (!r) throw notFound();
      if (r.userId === agentId) {
        throw new AppError(
          HttpStatus.FORBIDDEN,
          'SELF_REVIEW',
          'Another agent must handle your own request.',
        );
      }
      const done = dto.status === 'COMPLETED' || dto.status === 'REJECTED';
      await tx.privacyRequest.update({
        where: { id },
        data: {
          status: dto.status,
          handledById: agentId,
          completedAt: done ? new Date() : null,
          ...(dto.response?.trim()
            ? { responseEncrypted: this.crypto.encrypt(dto.response.trim()) }
            : {}),
        },
      });
      await this.audit.record(
        {
          actorType: 'ADMIN',
          actorUserId: agentId,
          action: 'privacy.request_updated',
          targetType: 'privacy_request',
          targetId: id,
          metadata: { status: dto.status },
          requestId,
        },
        tx,
      );
    });
  }
}
