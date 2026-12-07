import { Inject, Injectable } from '@nestjs/common';
import {
  ANONYMOUS_SENDER,
  invitationEmail,
  invitationLink,
  invitationSmsText,
  profileDraftEmail,
  setUpLink,
} from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { CryptoService } from '../crypto/crypto.service';
import { EMAIL_PROVIDER, type EmailProvider } from '../email/email-provider';
import { PrismaService } from '../prisma/prisma.service';
import { SMS_PROVIDER, type SmsProvider } from '../sms/sms-provider';
import type { InvitationSmsJob } from '../jobs/job-queue.service';
import { effectiveStatus } from './nomination-summary';

export type DeliveryOutcome =
  'SENT' | 'SKIPPED_CLOSED' | 'SKIPPED_ALREADY_SENT' | 'SKIPPED_SUPPRESSED';

export class InvitationNotYetVisibleError extends Error {
  constructor() {
    super('Invitation not found yet (transaction may not have committed); will retry');
  }
}

/**
 * Processes `invitation-sms` and `invitation-email` jobs. Idempotent: re-checks state and send count every time.
 * The raw token is generated here, at send time, so it is never stored in Redis (ADR 0012).
 */
@Injectable()
export class InvitationDeliveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  deliverSms(job: InvitationSmsJob): Promise<DeliveryOutcome> {
    return this.deliver(job, 'SMS', async ({ contact, sender, link }) => {
      await this.sms.send({ to: contact, body: invitationSmsText(sender, link) });
    });
  }

  deliverEmail(job: InvitationSmsJob): Promise<DeliveryOutcome> {
    return this.deliver(job, 'EMAIL', async ({ contact, sender, anonymous, nomineeName, link, token, nominationId }) => {
      // A circle invite carrying a profile the coordinator set up (ADR 0055) has its own email.
      const draft = await this.prisma.profileDraft.findUnique({
        where: { nominationId },
        include: { circle: { select: { name: true, owner: { select: { preferredName: true } } } }, nomination: { select: { messageEncrypted: true } } },
      });
      if (draft) {
        const circleName = draft.circle.name ?? `${draft.circle.owner.preferredName ?? sender}'s Singles Circle`;
        const message = draft.nomination?.messageEncrypted ? this.crypto.decrypt(draft.nomination.messageEncrypted) : null;
        const content = profileDraftEmail(sender, nomineeName, circleName, setUpLink(this.config.webBaseUrl, token), this.config.invitations.ttlDays, message);
        await this.email.send({ to: contact, tag: 'set-up', ...content });
        return;
      }
      const content = invitationEmail(
        sender,
        nomineeName,
        link,
        this.config.invitations.ttlDays,
        anonymous,
      );
      await this.email.send({ to: contact, tag: 'invitation', ...content });
    });
  }

  private async deliver(
    { invitationId, sendNumber }: InvitationSmsJob,
    channel: 'SMS' | 'EMAIL',
    send: (m: {
      contact: string;
      /** The nominator's name, or e.g. "A friend" if they chose not to be named. */
      sender: string;
      anonymous: boolean;
      nomineeName: string;
      link: string;
      token: string;
      nominationId: string;
    }) => Promise<void>,
  ): Promise<DeliveryOutcome> {
    const inv = await this.prisma.invitation.findUnique({
      where: { id: invitationId },
      include: { nomination: { include: { nominator: { select: { preferredName: true } } } } },
    });
    if (!inv) throw new InvitationNotYetVisibleError();
    if (
      inv.channel !== channel ||
      effectiveStatus(inv, new Date()) !== 'PENDING' ||
      !inv.nomination.contactEncrypted
    ) {
      return 'SKIPPED_CLOSED';
    }
    if (inv.sendCount >= sendNumber) return 'SKIPPED_ALREADY_SENT';
    if (
      await this.prisma.contactSuppression.findUnique({
        where: { contactHash: inv.nomination.contactHash },
      })
    ) {
      return 'SKIPPED_SUPPRESSED';
    }

    const token = this.crypto.randomToken(32);
    const n = inv.nomination;

    // Send first: a failure throws and BullMQ retries with backoff, leaving state untouched.
    await send({
      contact: this.crypto.decrypt(n.contactEncrypted!),
      sender: n.hideNominator
        ? ANONYMOUS_SENDER[n.relationship]
        : (n.nominator.preferredName ?? ANONYMOUS_SENDER[n.relationship]),
      anonymous: n.hideNominator,
      nomineeName: n.nomineeNameEncrypted ? this.crypto.decrypt(n.nomineeNameEncrypted) : 'there',
      link: invitationLink(this.config.webBaseUrl, token),
      token,
      nominationId: n.id,
    });

    // Conditional update keeps concurrent/duplicate runs from regressing state.
    await this.prisma.invitation.updateMany({
      where: { id: inv.id, status: 'PENDING', sendCount: { lt: sendNumber } },
      data: { tokenHash: this.crypto.sha256(token), sendCount: sendNumber, lastSentAt: new Date() },
    });
    return 'SENT';
  }
}
