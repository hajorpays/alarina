import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import type { ConsentSource } from '@prisma/client';
import { maskEmail, maskPhone, newSignInEmail, passwordProblem, type MeResponse } from '@alarina/shared';
import { EMAIL_PROVIDER, type EmailProvider } from '../email/email-provider';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { CryptoService } from '../crypto/crypto.service';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import { OtpService } from './otp.service';
import { PasswordService } from './password.service';
import { SessionService } from './session.service';
import { resolveContact, type SignInContact } from './contact';
import type { GoogleIdentity } from './google/google-provider';
import { AppealsService } from '../operations/appeals.service';

const INVALID_CODE = new AppError(
  HttpStatus.UNAUTHORIZED,
  'OTP_INVALID',
  'That code is incorrect or has expired.',
);

/** The same for an unknown email, a wrong password, no password set, or paused password sign-in. */
const INVALID_CREDENTIALS = new AppError(
  HttpStatus.UNAUTHORIZED,
  'INVALID_CREDENTIALS',
  'Email or password is incorrect.',
);

const GOOGLE_PENDING_MINUTES = 15;

export type SignInVia = 'EMAIL' | 'PHONE' | 'PASSWORD' | 'GOOGLE' | 'APPLE';

/** A Google or Apple account (ADR 0029, 0035). */
export type SocialProvider = 'GOOGLE' | 'APPLE';
/** The account id, and the provider-verified email. Apple may leave it out on later sign-ins. */
export interface SocialIdentity {
  sub: string;
  email?: string | null;
}

export type GoogleOutcome =
  | { kind: 'ok'; token: string }
  | { kind: 'pending'; pendingToken: string }
  | { kind: 'unavailable' }
  | { kind: 'conflict' }
  /** A new account, but the provider sent no email to create it with. */
  | { kind: 'no_email' };

type SignInResult = { token: string; me: MeResponse; isNewAccount: boolean };

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly otp: OtpService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly moduleRef: ModuleRef,
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider,
  ) {}

  private readonly logger = new Logger(AuthService.name);

  /** Same outcome whether or not an account exists — prevents account enumeration. */
  async requestCode(input: { email?: string; phone?: string }): Promise<SignInContact> {
    const contact = resolveContact(input);
    await this.otp.issue(contact, 'SIGN_IN');
    return contact;
  }

  /**
   * Verifies the code, then signs in or registers. Registration requires explicit consent;
   * if missing (or the policy version changed), the correct code is left unconsumed and the
   * client is asked for consent. Only someone holding a valid code ever learns that.
   *
   * With `newPassword`, the code doubles as proof of the email for setting or resetting a
   * password (ADR 0029).
   */
  async verifyAndSignIn(
    dto: {
      contact: SignInContact;
      code: string;
      acceptTerms?: boolean;
      confirmAdult?: boolean;
      deviceLabel?: string;
      newPassword?: string;
    },
    requestId?: string,
    opts: {
      /**
       * Runs inside the sign-in transaction after the user exists and before the session is
       * created. Throwing rolls back the whole sign-in (used by invitation acceptance).
       */
      onSignedIn?: (tx: Db, userId: string) => Promise<void>;
      consentSource?: ConsentSource;
    } = {},
  ): Promise<SignInResult> {
    const { contact } = dto;
    const contactHash = this.crypto.lookupHash(contact.value);
    const byEmail = contact.kind === 'EMAIL';

    let passwordHash: string | undefined;
    if (dto.newPassword !== undefined) {
      if (!byEmail) {
        throw new AppError(
          HttpStatus.BAD_REQUEST,
          'VALIDATION_FAILED',
          'Passwords are only for email sign-in.',
        );
      }
      const problem = passwordProblem(dto.newPassword, contact.value);
      if (problem) throw new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'WEAK_PASSWORD', problem);
      passwordHash = await this.passwords.hash(dto.newPassword);
    }

    const outcome = await this.prisma.$transaction(async (tx) => {
      const check = await this.otp.check(tx, contact, 'SIGN_IN', dto.code);
      if (check.result !== 'VALID' || !check.challengeId) return { kind: 'invalid' as const };

      const user = await tx.user.findUnique({
        where: byEmail ? { emailHash: contactHash } : { phoneHash: contactHash },
        select: { id: true, status: true, guestAt: true },
      });

      if (user && user.status !== 'ACTIVE') {
        await this.otp.consume(tx, check.challengeId);
        return {
          kind: 'unavailable' as const,
          userId: user.id,
          suspended: user.status === 'SUSPENDED',
        };
      }

      const hasCurrentConsent = user ? await this.hasCurrentConsent(tx, user.id) : false;
      const consentGiven = dto.acceptTerms === true && dto.confirmAdult === true;
      if (!hasCurrentConsent && !consentGiven) {
        return { kind: 'consent_required' as const, isNewAccount: !user || !!user.guestAt };
      }

      await this.otp.consume(tx, check.challengeId);
      const isNewAccount = !user || !!user.guestAt;
      const encrypted = this.crypto.encrypt(contact.value);
      const userId =
        user?.id ??
        (await this.registerAccount(
          tx,
          byEmail
            ? { emailHash: contactHash, emailEncrypted: encrypted, emailVerifiedAt: new Date() }
            : { phoneHash: contactHash, phoneEncrypted: encrypted, phoneVerifiedAt: new Date() },
          contact.kind,
          requestId,
        ));

      if (!hasCurrentConsent) {
        await this.grantRegistrationConsent(
          tx,
          userId,
          opts.consentSource ?? 'WEB_SIGN_IN',
          requestId,
        );
      }
      if (opts.onSignedIn) await opts.onSignedIn(tx, userId);
      if (passwordHash) await this.setPassword(tx, userId, passwordHash, isNewAccount, requestId);

      const token = await this.startSession(tx, userId, contact.kind, dto.deviceLabel, requestId);
      return { kind: 'ok' as const, userId, token, isNewAccount };
    });

    switch (outcome.kind) {
      case 'invalid':
        throw INVALID_CODE;
      case 'unavailable':
        throw await this.unavailable(outcome.userId, outcome.suspended);
      case 'consent_required':
        throw this.consentRequired(outcome.isNewAccount);
      case 'ok':
        return {
          token: outcome.token,
          me: await this.me(outcome.userId),
          isNewAccount: outcome.isNewAccount,
        };
    }
  }

  /**
   * Email + password sign-in (ADR 0029). Every failure looks the same, whether the email has no
   * account, the account has no password, the password is wrong, or password sign-in is paused
   * after repeated failures, so nothing here reveals who has an account.
   */
  async signInWithPassword(
    dto: {
      email: string;
      password: string;
      acceptTerms?: boolean;
      confirmAdult?: boolean;
      deviceLabel?: string;
    },
    requestId?: string,
  ): Promise<SignInResult> {
    const contact = resolveContact({ email: dto.email });
    const user = await this.prisma.user.findUnique({
      where: { emailHash: this.crypto.lookupHash(contact.value) },
      select: { id: true, status: true, passwordHash: true, passwordLockedUntil: true },
    });
    const locked = !!user?.passwordLockedUntil && user.passwordLockedUntil.getTime() > Date.now();
    // Always one argon2 verification, so response time is the same on every path.
    const ok = await this.passwords.verify(locked ? null : user?.passwordHash, dto.password);
    if (!user || !ok) {
      if (user?.passwordHash && !locked) await this.recordPasswordFailure(user.id, requestId);
      throw INVALID_CREDENTIALS;
    }
    if (user.status !== 'ACTIVE') {
      throw await this.unavailable(user.id, user.status === 'SUSPENDED');
    }

    const consentGiven = dto.acceptTerms === true && dto.confirmAdult === true;
    const token = await this.prisma.$transaction(async (tx) => {
      const current = await this.hasCurrentConsent(tx, user.id);
      if (!current && !consentGiven) return null;
      await tx.user.update({
        where: { id: user.id },
        data: { failedPasswordCount: 0, passwordLockedUntil: null },
      });
      if (!current) await this.grantRegistrationConsent(tx, user.id, 'WEB_SIGN_IN', requestId);
      return this.startSession(tx, user.id, 'PASSWORD', dto.deviceLabel, requestId);
    });
    if (!token) throw this.consentRequired(false);
    return { token, me: await this.me(user.id), isNewAccount: false };
  }

  /**
   * "Confirm it's you" without signing out (ADR 0020 step-up, used by the app's staff tools): the
   * signed-in person's own password starts a fresh session and ends the old one. A wrong
   * password is a 403, never a 401, so the app doesn't treat it as being signed out.
   */
  async reauthenticate(userId: string, sessionId: string, password: string, deviceLabel?: string, requestId?: string): Promise<SignInResult> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { status: true, passwordHash: true, passwordLockedUntil: true },
    });
    const locked = !!user?.passwordLockedUntil && user.passwordLockedUntil.getTime() > Date.now();
    const ok = await this.passwords.verify(locked ? null : user?.passwordHash, password);
    if (!user || !ok) {
      if (user?.passwordHash && !locked) await this.recordPasswordFailure(userId, requestId);
      throw new AppError(
        HttpStatus.FORBIDDEN,
        'WRONG_PASSWORD',
        user?.passwordHash ? "That password isn't right." : 'Your account has no password. Sign out and sign in again instead.',
      );
    }
    if (user.status !== 'ACTIVE') throw await this.unavailable(userId, user.status === 'SUSPENDED');
    const token = await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { failedPasswordCount: 0, passwordLockedUntil: null } });
      return this.startSession(tx, userId, 'PASSWORD', deviceLabel, requestId);
    });
    await this.sessions.revoke(sessionId, 'reauth');
    return { token, me: await this.me(userId), isNewAccount: false };
  }

  /** Counts a wrong password; at the limit, password sign-in pauses (email codes still work). */
  private async recordPasswordFailure(userId: string, requestId?: string) {
    const { maxFailures, lockMinutes } = this.config.password;
    await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.update({
        where: { id: userId },
        data: { failedPasswordCount: { increment: 1 } },
        select: { failedPasswordCount: true },
      });
      if (u.failedPasswordCount < maxFailures) return;
      await tx.user.update({
        where: { id: userId },
        data: {
          failedPasswordCount: 0,
          passwordLockedUntil: new Date(Date.now() + lockMinutes * 60_000),
        },
      });
      await this.audit.record(
        {
          actorType: 'SYSTEM',
          action: 'auth.password_locked',
          targetType: 'user',
          targetId: userId,
          metadata: { minutes: lockMinutes },
          requestId,
        },
        tx,
      );
    });
  }

  /**
   * Stores a new password hash. Changing it signs out every other device, so a reset after a
   * suspected compromise also ends an intruder's sessions.
   */
  private async setPassword(
    tx: Db,
    userId: string,
    passwordHash: string,
    isNewAccount: boolean,
    requestId?: string,
  ) {
    await tx.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        passwordSetAt: new Date(),
        failedPasswordCount: 0,
        passwordLockedUntil: null,
      },
    });
    const revoked = isNewAccount ? 0 : await this.sessions.revokeAll(userId, 'password_set', tx);
    await this.audit.record(
      {
        actorType: 'USER',
        actorUserId: userId,
        action: 'auth.password_set',
        targetType: 'user',
        targetId: userId,
        metadata: { sessionsRevoked: revoked },
        requestId,
      },
      tx,
    );
  }

  /** "Continue with Google" (ADR 0029). */
  signInWithGoogle(identity: GoogleIdentity, deviceLabel: string | undefined, requestId?: string) {
    return this.signInWithSocial('GOOGLE', identity, deviceLabel, requestId);
  }

  /**
   * Google or Apple, after the provider has verified the account. Matches by the linked account
   * id, then by the provider-verified email (linking it to that account). A new account, or one
   * that must accept updated terms, waits for the person's own consent.
   */
  async signInWithSocial(
    provider: SocialProvider,
    identity: SocialIdentity,
    deviceLabel: string | undefined,
    requestId?: string,
  ): Promise<GoogleOutcome> {
    const email = identity.email ? resolveContact({ email: identity.email }).value : null;
    const subHash = this.socialSubHash(provider, identity.sub);
    const emailHash = email ? this.crypto.lookupHash(email) : null;

    return this.prisma.$transaction(async (tx): Promise<GoogleOutcome> => {
      const user = await this.findForSocial(tx, provider, subHash, emailHash);
      if (user === 'conflict') return { kind: 'conflict' };
      if (user && user.status !== 'ACTIVE') return { kind: 'unavailable' };
      if (user && (await this.hasCurrentConsent(tx, user.id))) {
        await this.linkSocial(tx, provider, user, subHash, requestId);
        const token = await this.startSession(tx, user.id, provider, deviceLabel, requestId);
        return { kind: 'ok', token };
      }
      // Consent is still needed. Without an email there is nothing to create or confirm with.
      const pendingEmail = email ?? (user ? await this.storedEmail(tx, user.id) : null);
      if (!pendingEmail) return { kind: 'no_email' };
      const pendingToken = this.crypto.randomToken(32);
      await tx.pendingGoogleSignIn.create({
        data: {
          tokenHash: this.crypto.sha256(pendingToken),
          provider,
          googleSubHash: subHash,
          emailHash: this.crypto.lookupHash(pendingEmail),
          emailEncrypted: this.crypto.encrypt(pendingEmail),
          expiresAt: new Date(Date.now() + GOOGLE_PENDING_MINUTES * 60_000),
        },
      });
      return { kind: 'pending', pendingToken };
    });
  }

  /** The masked address of a waiting Google or Apple sign-in, or null if none or expired. */
  async pendingGoogle(pendingToken: string | undefined): Promise<{ emailMasked: string } | null> {
    const pending = await this.findPendingGoogle(this.prisma, pendingToken);
    return pending ? { emailMasked: maskEmail(this.crypto.decrypt(pending.emailEncrypted)) } : null;
  }

  /** Finishes a waiting Google or Apple sign-in once the person has given their own consent. */
  async completeGoogleSignIn(
    pendingToken: string | undefined,
    dto: { acceptTerms?: boolean; confirmAdult?: boolean; deviceLabel?: string },
    requestId?: string,
  ): Promise<SignInResult> {
    const outcome = await this.prisma.$transaction(async (tx) => {
      const pending = await this.findPendingGoogle(tx, pendingToken);
      if (!pending) return { kind: 'expired' as const };
      const provider = pending.provider;
      const user = await this.findForSocial(tx, provider, pending.googleSubHash, pending.emailHash);
      if (user === 'conflict') return { kind: 'expired' as const };
      if (user && user.status !== 'ACTIVE') {
        await tx.pendingGoogleSignIn.delete({ where: { id: pending.id } });
        return {
          kind: 'unavailable' as const,
          userId: user.id,
          suspended: user.status === 'SUSPENDED',
        };
      }
      if (dto.acceptTerms !== true || dto.confirmAdult !== true) {
        return { kind: 'consent_required' as const, isNewAccount: !user || !!user.guestAt };
      }
      await tx.pendingGoogleSignIn.delete({ where: { id: pending.id } });

      let userId: string;
      if (user) {
        userId = user.id;
        await this.linkSocial(tx, provider, user, pending.googleSubHash, requestId);
      } else {
        userId = await this.registerAccount(
          tx,
          {
            emailHash: pending.emailHash,
            emailEncrypted: pending.emailEncrypted,
            emailVerifiedAt: new Date(),
            ...(provider === 'GOOGLE'
              ? { googleSubHash: pending.googleSubHash }
              : { appleSubHash: pending.googleSubHash }),
          },
          provider,
          requestId,
        );
      }
      if (!(await this.hasCurrentConsent(tx, userId))) {
        await this.grantRegistrationConsent(tx, userId, 'WEB_SIGN_IN', requestId);
      }
      const token = await this.startSession(tx, userId, provider, dto.deviceLabel, requestId);
      return { kind: 'ok' as const, userId, token, isNewAccount: !user || !!user.guestAt };
    });

    switch (outcome.kind) {
      case 'expired':
        throw new AppError(
          HttpStatus.GONE,
          'GOOGLE_SIGN_IN_EXPIRED',
          'This sign-in has expired. Please try again.',
        );
      case 'unavailable':
        throw await this.unavailable(outcome.userId, outcome.suspended);
      case 'consent_required':
        throw this.consentRequired(outcome.isNewAccount);
      case 'ok':
        return {
          token: outcome.token,
          me: await this.me(outcome.userId),
          isNewAccount: outcome.isNewAccount,
        };
    }
  }

  private socialSubHash(provider: SocialProvider, sub: string): string {
    // Namespaced so an account id can never collide with an email, phone or other provider's hash.
    return this.crypto.lookupHash(`${provider === 'GOOGLE' ? 'google' : 'apple'}:${sub}`);
  }

  private async storedEmail(tx: Db, userId: string): Promise<string | null> {
    const u = await tx.user.findUnique({ where: { id: userId }, select: { emailEncrypted: true } });
    return u?.emailEncrypted ? this.crypto.decrypt(u.emailEncrypted) : null;
  }

  /** The account for a provider identity; 'conflict' if its email is linked to another account there. */
  private async findForSocial(
    tx: Db,
    provider: SocialProvider,
    subHash: string,
    emailHash: string | null,
  ) {
    const select = {
      id: true,
      status: true,
      googleSubHash: true,
      appleSubHash: true,
      emailVerifiedAt: true,
      guestAt: true,
    } as const;
    const bySub = await tx.user.findUnique({
      where: provider === 'GOOGLE' ? { googleSubHash: subHash } : { appleSubHash: subHash },
      select,
    });
    if (bySub) return bySub;
    if (!emailHash) return null;
    const byEmail = await tx.user.findUnique({ where: { emailHash }, select });
    const linked = provider === 'GOOGLE' ? byEmail?.googleSubHash : byEmail?.appleSubHash;
    if (linked && linked !== subHash) return 'conflict' as const;
    return byEmail;
  }

  private async linkSocial(
    tx: Db,
    provider: SocialProvider,
    user: {
      id: string;
      googleSubHash: string | null;
      appleSubHash: string | null;
      emailVerifiedAt: Date | null;
    },
    subHash: string,
    requestId?: string,
  ) {
    const google = provider === 'GOOGLE';
    if ((google ? user.googleSubHash : user.appleSubHash) === subHash) return;
    await tx.user.update({
      where: { id: user.id },
      data: {
        ...(google ? { googleSubHash: subHash } : { appleSubHash: subHash }),
        emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
      },
    });
    await this.audit.record(
      {
        actorType: 'USER',
        actorUserId: user.id,
        action: google ? 'auth.google_linked' : 'auth.apple_linked',
        targetType: 'user',
        targetId: user.id,
        requestId,
      },
      tx,
    );
  }

  private findPendingGoogle(db: Db, token: string | undefined) {
    if (!token || token.length > 128) return Promise.resolve(null);
    return db.pendingGoogleSignIn.findFirst({
      where: { tokenHash: this.crypto.sha256(token), expiresAt: { gt: new Date() } },
    });
  }

  /** Creates an account. Every account can act as a matchmaker; PARTICIPANT is never granted here. */
  private async registerAccount(
    tx: Db,
    contact:
      | {
          emailHash: string;
          emailEncrypted: string;
          emailVerifiedAt: Date;
          googleSubHash?: string;
          appleSubHash?: string;
        }
      | { phoneHash: string; phoneEncrypted: string; phoneVerifiedAt: Date },
    via: SignInVia,
    requestId?: string,
  ): Promise<string> {
    const created = await tx.user.create({
      data: {
        ...contact,
        ageConfirmedAt: new Date(),
        roles: { create: [{ role: 'MATCHMAKER' }] },
      },
      select: { id: true },
    });
    await this.audit.record(
      {
        actorType: 'USER',
        actorUserId: created.id,
        action: 'auth.account_registered',
        targetType: 'user',
        targetId: created.id,
        metadata: { via },
        requestId,
      },
      tx,
    );
    return created.id;
  }

  private async hasCurrentConsent(tx: Db, userId: string): Promise<boolean> {
    const latest = await tx.consentRecord.findFirst({
      where: { userId, type: 'ACCOUNT_REGISTRATION', status: 'GRANTED', withdrawnAt: null },
      orderBy: { grantedAt: 'desc' },
      select: { policyVersion: true },
    });
    return latest?.policyVersion === this.config.policy.combined;
  }

  private async grantRegistrationConsent(
    tx: Db,
    userId: string,
    source: ConsentSource,
    requestId?: string,
  ) {
    const policyVersion = this.config.policy.combined;
    await tx.consentRecord.create({
      data: { userId, type: 'ACCOUNT_REGISTRATION', status: 'GRANTED', policyVersion, source },
    });
    // A guest matchmaker (ADR 0030) who creates an account keeps their nominations.
    await tx.user.updateMany({
      where: { id: userId, guestAt: { not: null } },
      data: { guestAt: null },
    });
    await this.audit.record(
      {
        actorType: 'USER',
        actorUserId: userId,
        action: 'consent.granted',
        targetType: 'consent',
        metadata: { type: 'ACCOUNT_REGISTRATION', policyVersion },
        requestId,
      },
      tx,
    );
  }

  private async startSession(
    tx: Db,
    userId: string,
    via: SignInVia,
    deviceLabel: string | undefined,
    requestId?: string,
  ): Promise<string> {
    // Only accounts that have signed in before get an alert; a brand-new account doesn't.
    const before = await tx.session.count({ where: { userId } });
    const session = await this.sessions.create(userId, deviceLabel, tx);
    if (before > 0 && this.config.signInAlerts) {
      // After this transaction: the alert is best-effort and must never block or fail a sign-in.
      setImmediate(() => void this.alertNewSignIn(userId, deviceLabel));
    }
    await this.audit.record(
      {
        actorType: 'USER',
        actorUserId: userId,
        action: 'auth.sign_in',
        targetType: 'session',
        targetId: session.sessionId,
        metadata: { via },
        requestId,
      },
      tx,
    );
    return session.token;
  }

  /** "New sign-in to your account" by email, so someone else using a stolen password is noticed. */
  private async alertNewSignIn(userId: string, deviceLabel: string | undefined): Promise<void> {
    try {
      const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { emailEncrypted: true } });
      if (!user?.emailEncrypted) return;
      // The device label comes from the client: keep it short and on one line.
      const device = (deviceLabel ?? '').replace(/[\r\n<>]/g, ' ').trim().slice(0, 60) || 'a new device';
      const when = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', dateStyle: 'medium', timeStyle: 'short' }).format(new Date()) + ' (Lagos time)';
      await this.email.send({ to: this.crypto.decrypt(user.emailEncrypted), tag: 'new-sign-in', ...newSignInEmail(device, when) });
    } catch {
      this.logger.warn({ provider: this.email.name }, 'New sign-in alert email failed');
    }
  }

  private consentRequired(isNewAccount: boolean): AppError {
    return new AppError(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'CONSENT_REQUIRED',
      'Please confirm you are 18 or older and agree to the Terms and Privacy Notice.',
      {
        isNewAccount,
        termsVersion: this.config.policy.termsVersion,
        privacyVersion: this.config.policy.privacyVersion,
      },
    );
  }

  /** Only a suspended person, who has just proved they hold the account, learns how to appeal. */
  private async unavailable(userId: string, suspended: boolean): Promise<AppError> {
    return new AppError(
      HttpStatus.FORBIDDEN,
      'ACCOUNT_UNAVAILABLE',
      "This account can't sign in right now. Please contact support.",
      suspended ? { ...(await this.appeals().forSuspendedSignIn(userId)) } : undefined,
    );
  }

  async updatePreferredName(userId: string, preferredName: string, requestId?: string) {
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { preferredName } });
      await this.audit.record(
        {
          actorType: 'USER',
          actorUserId: userId,
          action: 'account.name_updated',
          targetType: 'user',
          targetId: userId,
          requestId,
        },
        tx,
      );
    });
    return this.me(userId);
  }

  async me(userId: string): Promise<MeResponse> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        preferredName: true,
        phoneEncrypted: true,
        emailEncrypted: true,
        passwordHash: true,
        googleSubHash: true,
        appleSubHash: true,
        createdAt: true,
        roles: { select: { role: true }, orderBy: { role: 'asc' } },
      },
    });
    return {
      id: user.id,
      preferredName: user.preferredName,
      phoneMasked: user.phoneEncrypted ? maskPhone(this.crypto.decrypt(user.phoneEncrypted)) : null,
      emailMasked: user.emailEncrypted ? maskEmail(this.crypto.decrypt(user.emailEncrypted)) : null,
      roles: user.roles.map((r) => r.role),
      signInMethods: {
        password: !!user.passwordHash,
        google: !!user.googleSubHash,
        apple: !!user.appleSubHash,
      },
      createdAt: user.createdAt.toISOString(),
    };
  }

  /** Resolved lazily: OperationsModule depends on AuthModule (support sign-out uses sessions). */
  private appeals(): AppealsService {
    return this.moduleRef.get(AppealsService, { strict: false });
  }
}
