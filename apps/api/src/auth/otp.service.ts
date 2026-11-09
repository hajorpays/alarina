import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { OtpPurpose } from '@prisma/client';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { CryptoService } from '../crypto/crypto.service';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { SMS_PROVIDER, type SmsProvider } from '../sms/sms-provider';
import { AppError } from '../common/app-error';

export type OtpCheck = 'VALID' | 'INVALID';

/**
 * Phone OTP challenges (ADR 0011). Codes are HMAC-hashed and bound to their challenge;
 * plaintext codes exist only in memory long enough to hand to the SMS provider.
 */
@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
  ) {}

  /** Serialises all OTP operations for one phone to make limits race-free. */
  private async lock(db: Db, phoneHash: string): Promise<void> {
    await db.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtext(${phoneHash}))) AS l`;
  }

  async issue(phoneE164: string, purpose: OtpPurpose): Promise<void> {
    const phoneHash = this.crypto.lookupHash(phoneE164);
    const { ttlSeconds, resendSeconds, maxPerHour } = this.config.otp;

    const issued = await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, phoneHash);
      const now = Date.now();
      const recent = await tx.otpChallenge.findMany({
        where: { phoneHash, purpose, createdAt: { gt: new Date(now - 3_600_000) } },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      });
      const last = recent[0];
      if (last && now - last.createdAt.getTime() < resendSeconds * 1000) {
        const wait = Math.ceil((resendSeconds * 1000 - (now - last.createdAt.getTime())) / 1000);
        return { limited: true as const, retryAfterSeconds: wait };
      }
      if (recent.length >= maxPerHour) {
        return { limited: true as const, retryAfterSeconds: 3600 };
      }

      // Only the newest challenge is ever valid.
      await tx.otpChallenge.updateMany({
        where: { phoneHash, purpose, consumedAt: null, invalidatedAt: null },
        data: { invalidatedAt: new Date() },
      });

      const code = this.crypto.generateOtp();
      const challenge = await tx.otpChallenge.create({
        data: {
          phoneHash,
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

    try {
      await this.sms.send({
        to: phoneE164,
        // Discreet wording: no mention of dating, matches or relationships (CLAUDE.md §6.12).
        body: `Your Alárinà code is ${issued.code}. It expires in ${Math.round(ttlSeconds / 60)} minutes. Never share this code.`,
      });
    } catch {
      // Never pretend delivery succeeded. Remove the undeliverable challenge so the failure
      // does not count against the user's resend/hourly limits, and report the failure.
      await this.prisma.otpChallenge.delete({ where: { id: issued.challengeId } });
      this.logger.warn({ provider: this.sms.name }, 'OTP SMS delivery failed');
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
    phoneE164: string,
    purpose: OtpPurpose,
    code: string,
  ): Promise<{ result: OtpCheck; challengeId?: string }> {
    const phoneHash = this.crypto.lookupHash(phoneE164);
    await this.lock(tx, phoneHash);

    const challenge = await tx.otpChallenge.findFirst({
      where: {
        phoneHash,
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
