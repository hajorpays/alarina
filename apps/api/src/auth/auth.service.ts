import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { Prisma, type ConsentSource } from '@prisma/client';
import { maskEmail, maskPhone, newSignInEmail, type MeResponse } from '@alarina/shared';
import { EMAIL_PROVIDER, type EmailProvider } from '../email/email-provider';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { CryptoService } from '../crypto/crypto.service';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import { OtpService } from './otp.service';
import { SessionService } from './session.service';
import { resolveContact, type SignInContact } from './contact';
import type { GoogleIdentity } from './google/google-provider';
import { AppealsService } from '../operations/appeals.service';
import { claimHostedAccount } from '../circles/hosted-claim';

const INVALID_CODE = new AppError(
  HttpStatus.UNAUTHORIZED,
  'OTP_INVALID',
  'That code is incorrect or has expired.',
);

const GOOGLE_PENDING_MINUTES = 15;

export type SignInVia = 'EMAIL' | 'PHONE' | 'REAUTH' | 'GOOGLE' | 'APPLE';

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
   */
  async verifyAndSignIn(
    dto: {
      contact: SignInContact;
      code: string;
      acceptTerms?: boolean;
      confirmAdult?: boolean;
      deviceLabel?: string;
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
   * "Confirm it's you" (ADR 0020, 0051): a code goes to the signed-in account's own email, never
   * to an address the caller names. It has its own purpose, so it can't be used to sign in.
   */
  async requestReauthCode(userId: string): Promise<void> {
    const email = await this.storedEmail(this.prisma, userId);
    if (!email) {
      throw new AppError(HttpStatus.CONFLICT, 'NO_EMAIL', 'Add an email address to your account first.');
    }
    await this.otp.issue({ kind: 'EMAIL', value: email }, 'REAUTH');
  }

  /**
   * The code from `requestReauthCode` starts a fresh session and ends the old one. A wrong code
   * is a 403, never a 401, so the app doesn't treat it as being signed out.
   */
  async reauthenticate(userId: string, sessionId: string, code: string, deviceLabel?: string, requestId?: string): Promise<SignInResult> {
    const token = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId }, select: { status: true } });
      const email = await this.storedEmail(tx, userId);
      const check = email ? await this.otp.check(tx, { kind: 'EMAIL', value: email }, 'REAUTH', code) : null;
      if (!user || !check || check.result !== 'VALID' || !check.challengeId) {
        throw new AppError(HttpStatus.FORBIDDEN, 'WRONG_CODE', 'That code is incorrect or has expired.');
      }
      if (user.status !== 'ACTIVE') return null;
      await this.otp.consume(tx, check.challengeId);
      const old = await tx.session.findUnique({ where: { id: sessionId }, select: { twoFactorAt: true, app: true } });
      const fresh = await this.startSession(tx, userId, 'REAUTH', deviceLabel, requestId);
      // The fresh session replaces this one on the same device: a phone stays a phone, and a staff
      // second factor already passed here carries over.
      if (old?.twoFactorAt || old?.app) {
        await tx.session.update({
          where: { tokenHash: this.crypto.sha256(fresh) },
          data: { twoFactorAt: old.twoFactorAt, app: old.app },
        });
      }
      return fresh;
    });
    if (!token) throw await this.unavailable(userId, true);
    await this.sessions.revoke(sessionId, 'reauth');
    return { token, me: await this.me(userId), isNewAccount: false };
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
    const email = identity.email ? resolveContact({ email: identity.email }, { verified: true }).value : null;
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

  /**
   * Records a sign-in identity token as used. False if it was already used. Apple tokens live 10
   * minutes, so the record is kept 15 (ADR 0050).
   */
  async consumeIdentityToken(token: string): Promise<boolean> {
    try {
      await this.prisma.usedIdentityToken.create({
        data: { tokenHash: this.crypto.sha256(token), expiresAt: new Date(Date.now() + 15 * 60_000) },
      });
      return true;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return false;
      throw e;
    }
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

  socialSubHash(provider: SocialProvider, sub: string): string {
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
    // A profile a friend set up and they agreed to by email becomes theirs (ADR 0055).
    const claimedDraft = await claimHostedAccount(tx, userId);
    if (claimedDraft) {
      await this.audit.record({ actorType: 'USER', actorUserId: userId, action: 'circle.set_up_claimed', targetType: 'profile_draft', targetId: claimedDraft, requestId }, tx);
    }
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

  /** "New sign-in to your account" by email, so a sign-in by someone with access to the inbox is noticed. */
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
        googleSubHash: true,
        appleSubHash: true,
        createdAt: true,
        roles: { select: { role: true }, orderBy: { role: 'asc' } },
        participantProfile: { select: { photos: { where: { position: 0 }, select: { position: true } } } },
        consents: { where: { type: 'PROFILE_PHOTO_DISCLOSURE', status: 'GRANTED', withdrawnAt: null }, select: { id: true }, take: 1 },
      },
    });
    return {
      id: user.id,
      preferredName: user.preferredName,
      phoneMasked: user.phoneEncrypted ? maskPhone(this.crypto.decrypt(user.phoneEncrypted)) : null,
      emailMasked: user.emailEncrypted ? maskEmail(this.crypto.decrypt(user.emailEncrypted)) : null,
      roles: user.roles.map((r) => r.role),
      signInMethods: {
        google: !!user.googleSubHash,
        apple: !!user.appleSubHash,
      },
      createdAt: user.createdAt.toISOString(),
      hasPhoto: !!user.participantProfile?.photos.length && user.consents.length > 0,
    };
  }

  /** Resolved lazily: OperationsModule depends on AuthModule (support sign-out uses sessions). */
  private appeals(): AppealsService {
    return this.moduleRef.get(AppealsService, { strict: false });
  }
}
