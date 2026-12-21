import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { OtpPurpose } from '@prisma/client';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { CryptoService } from '../crypto/crypto.service';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { SMS_UNAVAILABLE } from '../sms/sms-availability';
import { SMS_PROVIDER, type SmsProvider } from '../sms/sms-provider';
import { EMAIL_PROVIDER, type EmailProvider } from '../email/email-provider';
import { signInCodeEmail } from '@alarina/shared';
import type { SignInContact } from './contact';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';

export type OtpCheck = 'VALID' | 'INVALID';

/**
 * One-time sign-in codes by email or SMS (ADRs 0011, 0023). Codes are HMAC-hashed and bound
 * to their challenge; plaintext codes exist only in memory long enough to hand to the provider.
 * Limits apply per contact (address or number).
 */
@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider,
  ) {}

  /** Serialises all OTP operations for one contact to make limits race-free. */
  private async lock(db: Db, contactHash: string): Promise<void> {
    await lockKey(db, `otp:${contactHash}`);
  }

  async issue(contact: SignInContact, purpose: OtpPurpose): Promise<void> {
    if (contact.kind === 'PHONE' && !this.config.sms.enabled) throw SMS_UNAVAILABLE();
    const contactHash = this.crypto.lookupHash(contact.value);
    const { ttlSeconds, resendSeconds, maxPerHour, maxPerDay } = this.config.otp;
    // App Store review (APP_REVIEW_EMAIL): a fixed code for that one address, nothing emailed.
    const r = this.config.otp.review;
    const review = r && contact.kind === 'EMAIL' && purpose !== 'GUEST_ACTION' && contact.value.toLowerCase() === r.email ? r : null;

    const issued = await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, contactHash);
      const now = Date.now();
      const recent = await tx.otpChallenge.findMany({
        where: { contactHash, purpose, createdAt: { gt: new Date(now - 3_600_000) } },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      });
      const last = recent[0];
      // The review address is never locked out: Apple's reviewers may be several people on several
      // devices, retrying. Its code is fixed and nothing is emailed, so the send limits (there to stop
      // inbox flooding and code guessing by resends) protect nothing here. Expiry and attempts still hold.
      if (review) {
        // ...and a second reviewer asking for a code doesn't cancel the first one's.
      } else if (last && now - last.createdAt.getTime() < resendSeconds * 1000) {
        const wait = Math.ceil((resendSeconds * 1000 - (now - last.createdAt.getTime())) / 1000);
        return { limited: true as const, retryAfterSeconds: wait };
      }
      if (!review && recent.length >= maxPerHour) {
        return { limited: true as const, retryAfterSeconds: 3600 };
      }
      // Across every purpose: one inbox can't be sent an endless stream of codes.
      const today = review
        ? 0
        : await tx.otpChallenge.count({
            where: { contactHash, createdAt: { gt: new Date(now - 86_400_000) } },
          });
      if (today >= maxPerDay) {
        return { limited: true as const, retryAfterSeconds: 86_400 };
      }

      // Only the newest challenge is ever valid (except for the review address, see above).
      if (!review) {
        await tx.otpChallenge.updateMany({
          where: { contactHash, purpose, consumedAt: null, invalidatedAt: null },
          data: { invalidatedAt: new Date() },
        });
      }

      const code = review ? review.code : this.crypto.generateOtp();
      const challenge = await tx.otpChallenge.create({
        data: {
          contactHash,
          purpose,
          codeHash: 'pending',
          expiresAt: new Date(now + ttlSeconds * 1000),
        },
        select: { id: true },
      });
      await tx.otpChallenge.update({
        where: { id: challenge.id },
        data: { codeHash: this.crypto.otpHash(challenge.id, code) },
      });
      return { limited: false as const, challengeId: challenge.id, code };
    });

    if (issued.limited) {
      throw new AppError(
        HttpStatus.TOO_MANY_REQUESTS,
        'OTP_RATE_LIMITED',
        'Too many codes requested. Please wait before trying again.',
        { retryAfterSeconds: issued.retryAfterSeconds },
      );
    }

    if (review) {
      this.logger.warn({ purpose }, 'App Review sign-in code issued');
      return;
    }
    try {
      const minutes = Math.round(ttlSeconds / 60);
      // Discreet wording: no mention of dating, matches or relationships (CLAUDE.md §6.12).
      if (contact.kind === 'EMAIL') {
        await this.email.send({
          to: contact.value,
          tag: 'sign-in-code',
          ...signInCodeEmail(
            issued.code,
            minutes,
            purpose === 'GUEST_ACTION' ? 'Your confirmation code' : 'Your sign-in code',
          ),
        });
      } else {
        await this.sms.send({
          to: contact.value,
          body: `Your MyAlárinà code is ${issued.code}. It expires in ${minutes} minutes. Never share this code.`,
        });
      }
    } catch {
      // Never pretend delivery succeeded. Remove the undeliverable challenge so the failure
      // does not count against the user's resend/hourly limits, and report the failure.
      await this.prisma.otpChallenge.delete({ where: { id: issued.challengeId } });
      this.logger.warn(
        {
          channel: contact.kind,
          provider: contact.kind === 'EMAIL' ? this.email.name : this.sms.name,
        },
        'OTP delivery failed',
      );
      throw new AppError(
        HttpStatus.SERVICE_UNAVAILABLE,
        'OTP_DELIVERY_FAILED',
        "We couldn't send a code right now. Please try again shortly.",
      );
    }
  }

  /**
   * Checks a code against the newest live challenge, counting failed attempts.
   * A VALID result does NOT consume the challenge — call `consume` once sign-in completes,
   * so a correct code can be re-submitted after a consent step.
   */
  async check(
    tx: Db,
    contact: SignInContact,
    purpose: OtpPurpose,
    code: string,
  ): Promise<{ result: OtpCheck; challengeId?: string }> {
    const contactHash = this.crypto.lookupHash(contact.value);
    await this.lock(tx, contactHash);

    const challenge = await tx.otpChallenge.findFirst({
      where: {
        contactHash,
        purpose,
        consumedAt: null,
        invalidatedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge) return { result: 'INVALID' };

    if (challenge.attempts >= this.config.otp.maxAttempts) {
      await tx.otpChallenge.update({
        where: { id: challenge.id },
        data: { invalidatedAt: new Date() },
      });
      return { result: 'INVALID' };
    }

    const ok = this.crypto.safeEqualHex(
      this.crypto.otpHash(challenge.id, code),
      challenge.codeHash,
    );
    if (!ok) {
      const attempts = challenge.attempts + 1;
      await tx.otpChallenge.update({
        where: { id: challenge.id },
        data: {
          attempts,
          invalidatedAt: attempts >= this.config.otp.maxAttempts ? new Date() : undefined,
        },
      });
      return { result: 'INVALID' };
    }
    return { result: 'VALID', challengeId: challenge.id };
  }

  async consume(tx: Db, challengeId: string): Promise<void> {
    await tx.otpChallenge.update({ where: { id: challengeId }, data: { consumedAt: new Date() } });
  }
}
