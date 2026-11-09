import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { maskPhone, normalizeNigerianPhone, type MeResponse } from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { CryptoService } from '../crypto/crypto.service';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import { OtpService } from './otp.service';
import { SessionService } from './session.service';
import type { VerifyOtpDto } from './dto';

const INVALID_CODE = new AppError(
  HttpStatus.UNAUTHORIZED,
  'OTP_INVALID',
  'That code is incorrect or has expired.',
);

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly otp: OtpService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  normalisePhone(input: string): string {
    const phone = normalizeNigerianPhone(input);
    if (!phone) {
      throw new AppError(
        HttpStatus.BAD_REQUEST,
        'INVALID_PHONE',
        'Enter a valid Nigerian mobile number, e.g. 0803 123 4567.',
      );
    }
    return phone;
  }

  /** Same outcome whether or not an account exists — prevents account enumeration. */
  async requestCode(phoneInput: string): Promise<void> {
    await this.otp.issue(this.normalisePhone(phoneInput), 'SIGN_IN');
  }

  /**
   * Verifies the code, then signs in or registers. Registration requires explicit consent;
   * if missing (or the policy version changed), the correct code is left unconsumed and the
   * client is asked for consent. Only someone holding a valid code ever learns that.
   */
  async verifyAndSignIn(
    dto: VerifyOtpDto,
    requestId?: string,
  ): Promise<{ token: string; me: MeResponse; isNewAccount: boolean }> {
    const phone = this.normalisePhone(dto.phone);
    const phoneHash = this.crypto.lookupHash(phone);
    const policyVersion = this.config.policy.combined;

    const outcome = await this.prisma.$transaction(async (tx) => {
      const check = await this.otp.check(tx, phone, 'SIGN_IN', dto.code);
      if (check.result !== 'VALID' || !check.challengeId) return { kind: 'invalid' as const };

      let user = await tx.user.findUnique({
        where: { phoneHash },
        include: {
          consents: {
            where: { type: 'ACCOUNT_REGISTRATION', status: 'GRANTED', withdrawnAt: null },
            orderBy: { grantedAt: 'desc' },
            take: 1,
          },
        },
      });

      if (user && user.status !== 'ACTIVE') {
        await this.otp.consume(tx, check.challengeId);
        return { kind: 'unavailable' as const };
      }

      const hasCurrentConsent = user?.consents[0]?.policyVersion === policyVersion;
      const consentGiven = dto.acceptTerms === true && dto.confirmAdult === true;
      if (!hasCurrentConsent && !consentGiven) {
        return { kind: 'consent_required' as const, isNewAccount: !user };
      }

      await this.otp.consume(tx, check.challengeId);
      const isNewAccount = !user;

      if (!user) {
        const created = await tx.user.create({
          data: {
            phoneHash,
            phoneEncrypted: this.crypto.encrypt(phone),
            phoneVerifiedAt: new Date(),
            ageConfirmedAt: new Date(),
            // Every account can act as a matchmaker. PARTICIPANT is never granted here.
            roles: { create: [{ role: 'MATCHMAKER' }] },
          },
        });
        await this.audit.record(
          {
            actorType: 'USER',
            actorUserId: created.id,
            action: 'auth.account_registered',
            targetType: 'user',
            targetId: created.id,
            requestId,
          },
          tx,
        );
        user = { ...created, consents: [] };
      }

      if (!hasCurrentConsent) {
        await this.recordRegistrationConsent(tx, user.id, policyVersion);
        await this.audit.record(
          {
            actorType: 'USER',
            actorUserId: user.id,
            action: 'consent.granted',
            targetType: 'consent',
            metadata: { type: 'ACCOUNT_REGISTRATION', policyVersion },
            requestId,
          },
          tx,
        );
      }

      const session = await this.sessions.create(user.id, dto.deviceLabel, tx);
      await this.audit.record(
        {
          actorType: 'USER',
          actorUserId: user.id,
          action: 'auth.sign_in',
          targetType: 'session',
          targetId: session.sessionId,
          requestId,
        },
        tx,
      );
      return { kind: 'ok' as const, userId: user.id, token: session.token, isNewAccount };
    });

    switch (outcome.kind) {
      case 'invalid':
        throw INVALID_CODE;
      case 'unavailable':
        throw new AppError(
          HttpStatus.FORBIDDEN,
          'ACCOUNT_UNAVAILABLE',
          "This account can't sign in right now. Please contact support.",
        );
      case 'consent_required':
        throw new AppError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'CONSENT_REQUIRED',
          'Please confirm you are 18 or older and agree to the Terms and Privacy Notice.',
          {
            isNewAccount: outcome.isNewAccount,
            termsVersion: this.config.policy.termsVersion,
            privacyVersion: this.config.policy.privacyVersion,
          },
        );
      case 'ok':
        return {
          token: outcome.token,
          me: await this.me(outcome.userId),
          isNewAccount: outcome.isNewAccount,
        };
    }
  }

  private async recordRegistrationConsent(tx: Db, userId: string, policyVersion: string) {
    await tx.consentRecord.create({
      data: {
        userId,
        type: 'ACCOUNT_REGISTRATION',
        status: 'GRANTED',
        policyVersion,
        source: 'WEB_SIGN_IN',
      },
    });
  }

  async me(userId: string): Promise<MeResponse> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        preferredName: true,
        phoneEncrypted: true,
        createdAt: true,
        roles: { select: { role: true }, orderBy: { role: 'asc' } },
      },
    });
    return {
      id: user.id,
      preferredName: user.preferredName,
      phoneMasked: maskPhone(this.crypto.decrypt(user.phoneEncrypted)),
      roles: user.roles.map((r) => r.role),
      createdAt: user.createdAt.toISOString(),
    };
  }
}
