import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
  ANONYMOUS_CHANNELS,
  invitationLink,
  emailProblem,
  normalizeEmail,
  normalizeNigerianPhone,
  type InvitationChannel,
  whatsappShareText,
  inviteLinkText,
  whatsappUrl,
  type CreateNominationResponse,
  type NominationSummary,
  type ShareDetails,
} from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { CryptoService } from '../crypto/crypto.service';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { JobQueueService } from '../jobs/job-queue.service';
import { AppError } from '../common/app-error';
import { SMS_UNAVAILABLE } from '../sms/sms-availability';
import { lockKey } from '../common/db-lock';
import type { CreateNominationDto } from './dto';
import { effectiveStatus, resendAvailableAt, toNominationSummary } from './nomination-summary';

const DAY_MS = 86_400_000;

/** One message for every contact-level block, so no rule or account state is revealed (ADR 0012). */
const NOT_POSSIBLE = () =>
  new AppError(
    HttpStatus.UNPROCESSABLE_ENTITY,
    'INVITATION_NOT_POSSIBLE',
    "We can't send an invitation to this person right now. People can choose not to receive invitations, and we limit how often anyone is invited.",
  );

const NOT_FOUND = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Nomination not found.');

@Injectable()
export class NominationsService {
  private readonly logger = new Logger(NominationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly jobs: JobQueueService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async create(
    nominatorId: string,
    dto: CreateNominationDto,
    requestId?: string,
    /** An invite into the nominator's own circle (ADR 0037): email only, always named. */
    circleId?: string,
    /** Runs in the same transaction once the nomination exists (ADR 0055 links its profile draft). */
    afterCreate?: (tx: Db, nominationId: string) => Promise<void>,
  ): Promise<CreateNominationResponse> {
    const byEmail = dto.channel === 'EMAIL';
    // A shared link (ADR 0045): no contact at all. The nominator sends it from their own phone.
    const byLink = dto.channel === 'LINK';
    if (circleId && (!byEmail || dto.hideMyName)) throw new AppError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Circle invites go by email, with your name.');
    // WhatsApp and SMS invitations are accepted with an SMS code, so both need SMS (ADR 0024).
    if (!byEmail && !byLink && !this.config.sms.enabled) throw SMS_UNAVAILABLE();
    // The contact is a phone (WhatsApp, SMS) or an email address (EMAIL) — ADR 0022.
    const contact = byLink
      ? `link:${this.crypto.randomToken(16)}`
      : byEmail
        ? emailProblem(dto.email ?? '')
          ? null
          : normalizeEmail(dto.email ?? '')
        : normalizeNigerianPhone(dto.phone ?? '');
    if (!contact) {
      throw byEmail
        ? new AppError(
            HttpStatus.BAD_REQUEST,
            'INVALID_EMAIL',
            emailProblem(dto.email ?? '') ?? "Enter your friend's email address, like tolu@example.com.",
          )
        : new AppError(
            HttpStatus.BAD_REQUEST,
            'INVALID_PHONE',
            "Enter your friend's Nigerian mobile number, e.g. 0803 123 4567.",
          );
    }
    const contactHash = this.crypto.lookupHash(contact);
    const now = new Date();
    const limits = this.config.invitations;

    const nominator = await this.prisma.user.findUniqueOrThrow({
      where: { id: nominatorId },
      select: { preferredName: true, phoneHash: true, emailHash: true },
    });
    if (!nominator.preferredName) {
      throw new AppError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'NAME_REQUIRED',
        'Add your name first so your friend knows the invitation is from you.',
      );
    }
    if (nominator.phoneHash === contactHash || nominator.emailHash === contactHash) {
      throw new AppError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'SELF_NOMINATION',
        "You can't nominate yourself. You can join matchmaking directly from your account.",
      );
    }

    if (dto.hideMyName && !ANONYMOUS_CHANNELS.includes(dto.channel)) {
      // A WhatsApp message comes from the nominator's own number, so we can't keep them unnamed.
      throw new AppError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'ANONYMOUS_NOT_POSSIBLE',
        'A WhatsApp invitation comes from your own number, so your friend will know it is from you. Send it by email to stay unnamed.',
      );
    }

    const token = dto.channel === 'WHATSAPP_LINK' || byLink ? this.crypto.randomToken(32) : null;

    const nomination = await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `nominator:${nominatorId}`);
      await lockKey(tx, `contact:${contactHash}`);

      // 1. Checks about the nominator's own activity — safe to be specific.
      const ownPending = await tx.nomination.findFirst({
        where: {
          nominatorId,
          contactHash,
          invitation: { is: { status: 'PENDING', expiresAt: { gt: now } } },
        },
        select: { id: true },
      });
      if (ownPending) {
        throw new AppError(
          HttpStatus.CONFLICT,
          'ALREADY_INVITED',
          "You've already invited this person. You can resend from your invitations list.",
        );
      }
      const [today, month] = await Promise.all([
        tx.nomination.count({
          where: { nominatorId, createdAt: { gt: new Date(now.getTime() - DAY_MS) } },
        }),
        tx.nomination.count({
          where: { nominatorId, createdAt: { gt: new Date(now.getTime() - 30 * DAY_MS) } },
        }),
      ]);
      if (today >= limits.perNominatorPerDay || month >= limits.perNominatorPerMonth) {
        throw new AppError(
          HttpStatus.TOO_MANY_REQUESTS,
          'NOMINATION_LIMIT',
          "You've reached the limit for invitations for now. Thank you for thinking of your friends — please try again later.",
        );
      }

      // 2. Contact-level protections — always the same generic refusal.
      if (await this.contactBlocked(tx, contactHash, now)) throw NOT_POSSIBLE();

      const created = await tx.nomination.create({
        data: {
          nominatorId,
          contactHash,
          nomineeNameEncrypted: this.crypto.encrypt(dto.nomineeName),
          // A link has no contact: the hash above is random, so contact checks never match it.
          contactEncrypted: byLink ? null : this.crypto.encrypt(contact),
          messageEncrypted: dto.message ? this.crypto.encrypt(dto.message) : null,
          relationship: dto.relationship,
          acquaintance: dto.acquaintance ?? null,
          hideNominator: dto.hideMyName ?? false,
          circleId: circleId ?? null,
          invitation: {
            create: {
              channel: dto.channel,
              expiresAt: new Date(now.getTime() + limits.ttlDays * DAY_MS),
              ...(token
                ? { tokenHash: this.crypto.sha256(token), sendCount: 1, lastSentAt: now }
                : {}),
            },
          },
        },
        include: { invitation: true },
      });
      if (afterCreate) await afterCreate(tx, created.id);
      await this.audit.record(
        {
          actorType: 'USER',
          actorUserId: nominatorId,
          action: 'nomination.created',
          targetType: 'nomination',
          targetId: created.id,
          metadata: {
            channel: dto.channel,
            relationship: dto.relationship,
            hideNominator: dto.hideMyName ?? false,
            circleInvite: !!circleId,
          },
          requestId,
        },
        tx,
      );
      // Enqueue inside the transaction: if Redis is unavailable nothing is created, so we never
      // claim an SMS is on its way when it is not. The worker retries if it runs before commit.
      if (dto.channel !== 'WHATSAPP_LINK' && !byLink)
        await this.enqueue(dto.channel, created.invitation!.id, 1);
      return created;
    });

    return {
      nomination: toNominationSummary(nomination, this.crypto, this.config, now),
      share: token ? this.shareDetails(dto.nomineeName, byLink ? null : contact, token) : null,
    };
  }

  async list(nominatorId: string): Promise<NominationSummary[]> {
    const rows = await this.prisma.nomination.findMany({
      // Friend set-ups have their own list, which never shows a "no" (ADR 0055).
      where: { nominatorId, draft: { is: null } },
      include: { invitation: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const now = new Date();
    return rows
      .filter((r) => r.invitation)
      .map((r) => toNominationSummary(r, this.crypto, this.config, now));
  }

  async resend(
    nominatorId: string,
    id: string,
    requestId?: string,
  ): Promise<CreateNominationResponse> {
    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      // Object-level authorisation: someone else's nomination is indistinguishable from a missing one.
      const n = await tx.nomination.findFirst({
        where: { id, nominatorId },
        include: { invitation: true },
      });
      if (!n?.invitation) throw NOT_FOUND();
      await lockKey(tx, `contact:${n.contactHash}`);

      const inv = n.invitation;
      if (inv.channel !== 'EMAIL' && !this.config.sms.enabled) throw SMS_UNAVAILABLE();
      if (!resendAvailableAt(inv, this.config, now).canResend) {
        throw new AppError(
          HttpStatus.CONFLICT,
          'RESEND_NOT_AVAILABLE',
          'This invitation can’t be resent right now.',
        );
      }
      if (await tx.contactSuppression.findUnique({ where: { contactHash: n.contactHash } })) {
        throw NOT_POSSIBLE();
      }
      const sendNumber = inv.sendCount + 1;
      const expiresAt = new Date(now.getTime() + this.config.invitations.ttlDays * DAY_MS);
      let token: string | null = null;

      if (inv.channel === 'WHATSAPP_LINK' || inv.channel === 'LINK') {
        token = this.crypto.randomToken(32);
        // Rotating the token invalidates the previous link.
        await tx.invitation.update({
          where: { id: inv.id },
          data: {
            tokenHash: this.crypto.sha256(token),
            sendCount: sendNumber,
            lastSentAt: now,
            expiresAt,
          },
        });
      } else {
        await tx.invitation.update({ where: { id: inv.id }, data: { expiresAt } });
        await this.enqueue(inv.channel, inv.id, sendNumber);
      }
      await this.audit.record(
        {
          actorType: 'USER',
          actorUserId: nominatorId,
          action: 'nomination.resent',
          targetType: 'nomination',
          targetId: n.id,
          metadata: { channel: inv.channel, sendNumber },
          requestId,
        },
        tx,
      );
      const fresh = await tx.nomination.findUniqueOrThrow({
        where: { id: n.id },
        include: { invitation: true },
      });
      return { fresh, token };
    });

    const { fresh, token } = result;
    let share: ShareDetails | null = null;
    if (token && fresh.nomineeNameEncrypted && (fresh.contactEncrypted || fresh.invitation?.channel === 'LINK')) {
      share = this.shareDetails(
        this.crypto.decrypt(fresh.nomineeNameEncrypted),
        fresh.contactEncrypted ? this.crypto.decrypt(fresh.contactEncrypted) : null,
        token,
      );
    }
    return { nomination: toNominationSummary(fresh, this.crypto, this.config, now), share };
  }

  async withdraw(nominatorId: string, id: string, requestId?: string): Promise<NominationSummary> {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const n = await tx.nomination.findFirst({
        where: { id, nominatorId },
        include: { invitation: true },
      });
      if (!n?.invitation) throw NOT_FOUND();
      if (effectiveStatus(n.invitation, now) !== 'PENDING') {
        throw new AppError(
          HttpStatus.CONFLICT,
          'INVITATION_CLOSED',
          'This invitation is no longer open.',
        );
      }
      await tx.invitation.update({
        where: { id: n.invitation.id },
        data: { status: 'WITHDRAWN', closedAt: now },
      });
      await this.audit.record(
        {
          actorType: 'USER',
          actorUserId: nominatorId,
          action: 'nomination.withdrawn',
          targetType: 'nomination',
          targetId: n.id,
          requestId,
        },
        tx,
      );
      const fresh = await tx.nomination.findUniqueOrThrow({
        where: { id },
        include: { invitation: true },
      });
      return toNominationSummary(fresh, this.crypto, this.config, now);
    });
  }

  /** Opt-out, decline cooldown, or the per-contact cap across all matchmakers. */
  private async contactBlocked(tx: Db, contactHash: string, now: Date): Promise<boolean> {
    const l = this.config.invitations;
    const [suppressed, recentDecline, recentInvites] = await Promise.all([
      tx.contactSuppression.findUnique({ where: { contactHash } }),
      tx.invitation.findFirst({
        where: {
          status: 'DECLINED',
          respondedAt: { gt: new Date(now.getTime() - l.declineCooldownDays * DAY_MS) },
          nomination: { contactHash },
        },
        select: { id: true },
      }),
      tx.nomination.count({
        where: { contactHash, createdAt: { gt: new Date(now.getTime() - 90 * DAY_MS) } },
      }),
    ]);
    return Boolean(suppressed || recentDecline || recentInvites >= l.perContactPer90Days);
  }

  private async enqueue(
    channel: InvitationChannel,
    invitationId: string,
    sendNumber: number,
  ): Promise<void> {
    try {
      if (channel === 'EMAIL') await this.jobs.enqueueInvitationEmail({ invitationId, sendNumber });
      else await this.jobs.enqueueInvitationSms({ invitationId, sendNumber });
    } catch (err) {
      this.logger.error({ err: (err as Error).message, channel }, 'Could not enqueue invitation');
      throw new AppError(
        HttpStatus.SERVICE_UNAVAILABLE,
        'DELIVERY_UNAVAILABLE',
        channel === 'EMAIL'
          ? "We can't send emails right now. Try sharing the invitation on WhatsApp instead, or try again shortly."
          : "We can't send text messages right now. Try sharing the invitation on WhatsApp instead, or try again shortly.",
      );
    }
  }

  private shareDetails(nomineeName: string, phone: string | null, token: string): ShareDetails {
    const link = invitationLink(this.config.webBaseUrl, token);
    const message = phone ? whatsappShareText(nomineeName, link) : inviteLinkText(nomineeName, link);
    return { link, message, whatsappUrl: whatsappUrl(phone, message) };
  }
}
