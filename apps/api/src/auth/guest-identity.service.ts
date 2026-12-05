import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { ConsentSource } from '@prisma/client';
import { guestManageEmail } from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import { CryptoService } from '../crypto/crypto.service';
import { EMAIL_PROVIDER, type EmailProvider } from '../email/email-provider';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { resolveContact } from './contact';
import { OtpService } from './otp.service';

export interface GuestDetails {
  email: string;
  code: string;
  name: string;
  confirmAdult: boolean;
  acceptTerms: boolean;
}

export interface ConfirmedGuest {
  userId: string;
  email: string;
  challengeId: string;
}

/**
 * Who a guest matchmaker is (ADR 0030). A guest proves their own email with a code; behind the
 * scenes they are a minimal `users` row (`guest_at` set, no sessions), so every limit and
 * provenance rule written for account holders applies unchanged. An existing account with the
 * same email is reused as is, and creating an account later upgrades the guest record.
 */
@Injectable()
export class GuestIdentityService {
  private readonly logger = new Logger(GuestIdentityService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly otp: OtpService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider,
  ) {}

  /** Same response whether or not the address is known. */
  async requestCode(email: string): Promise<{ resendAfterSeconds: number }> {
    await this.otp.issue(resolveContact({ email }), 'GUEST_ACTION');
    return { resendAfterSeconds: this.config.otp.resendSeconds };
  }

  /**
   * Checks the code and finds or creates the guest. The code is not consumed here: call
   * `finish` once the guest's action has succeeded, so a refusal (a limit, a duplicate) can be
   * fixed and resubmitted with the same code.
   */
  async confirm(
    d: GuestDetails,
    source: ConsentSource,
    requestId?: string,
  ): Promise<ConfirmedGuest> {
    if (d.confirmAdult !== true || d.acceptTerms !== true) {
      throw new AppError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'CONSENT_REQUIRED',
        'Please confirm you are 18 or older and agree to the Terms and Privacy Notice.',
      );
    }
    const contact = resolveContact({ email: d.email });
    const emailHash = this.crypto.lookupHash(contact.value);
    const policyVersion = this.config.policy.combined;

    return this.prisma.$transaction(async (tx) => {
      const check = await this.otp.check(tx, contact, 'GUEST_ACTION', d.code);
      if (check.result !== 'VALID' || !check.challengeId) {
        throw new AppError(
          HttpStatus.UNAUTHORIZED,
          'OTP_INVALID',
          'That code is incorrect or has expired.',
        );
      }
      const existing = await tx.user.findUnique({
        where: { emailHash },
        select: { id: true, status: true, guestAt: true, preferredName: true },
      });
      if (existing && existing.status !== 'ACTIVE') {
        throw new AppError(
          HttpStatus.FORBIDDEN,
          'ACCOUNT_UNAVAILABLE',
          "This email can't be used for this right now.",
        );
      }

      let id: string;
      if (!existing) {
        const created = await tx.user.create({
          data: {
            emailHash,
            emailEncrypted: this.crypto.encrypt(contact.value),
            emailVerifiedAt: new Date(),
            preferredName: d.name,
            ageConfirmedAt: new Date(),
            guestAt: new Date(),
            roles: { create: [{ role: 'MATCHMAKER' }] },
          },
          select: { id: true },
        });
        id = created.id;
        await this.audit.record(
          {
            actorType: 'USER',
            actorUserId: id,
            action: 'guest.registered',
            targetType: 'user',
            targetId: id,
            requestId,
          },
          tx,
        );
      } else {
        id = existing.id;
        // A guest's name is whatever they typed last. A full account's chosen name is kept.
        if (existing.guestAt || !existing.preferredName) {
          await tx.user.update({ where: { id }, data: { preferredName: d.name } });
        }
      }

      if (!existing || existing.guestAt) {
        const current = await tx.consentRecord.findFirst({
          where: { userId: id, type: 'GUEST_MATCHMAKER', status: 'GRANTED', withdrawnAt: null },
          orderBy: { grantedAt: 'desc' },
          select: { policyVersion: true },
        });
        if (current?.policyVersion !== policyVersion) {
          await tx.consentRecord.create({
            data: {
              userId: id,
              type: 'GUEST_MATCHMAKER',
              status: 'GRANTED',
              policyVersion,
              source,
            },
          });
          await this.audit.record(
            {
              actorType: 'USER',
              actorUserId: id,
              action: 'consent.granted',
              targetType: 'consent',
              metadata: { type: 'GUEST_MATCHMAKER', policyVersion },
              requestId,
            },
            tx,
          );
        }
      }
      return { userId: id, email: contact.value, challengeId: check.challengeId };
    });
  }

  /**
   * Completes a guest action: stores the hash of a new private link on the record via `attach`,
   * consumes the code, and emails the link (best effort; it is also shown on screen).
   */
  async finish(
    guest: ConfirmedGuest,
    path: string,
    attach: (tokenHash: string, tx: Db) => Promise<unknown>,
  ): Promise<string> {
    const token = this.crypto.randomToken(32);
    await this.prisma.$transaction(async (tx) => {
      await attach(this.crypto.sha256(token), tx);
      await this.otp.consume(tx, guest.challengeId);
    });
    const url = `${this.config.webBaseUrl}${path}/${token}`;
    try {
      await this.email.send({ to: guest.email, tag: 'guest-link', ...guestManageEmail(url) });
    } catch {
      this.logger.warn({ provider: this.email.name }, 'Guest link email failed');
    }
    return url;
  }

  tokenHash(token: string): string {
    return this.crypto.sha256(token);
  }
}
