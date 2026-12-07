import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { isAdminRole } from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { CryptoService } from '../crypto/crypto.service';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthContext } from '../common/request-context';
import { SessionService } from './session.service';
import { matchTotp, newTotpSecret, totpUri } from './totp';

export interface StaffTwoFactorStatus {
  /** Staff tools need the second factor on this deployment. */
  required: boolean;
  /** An authenticator app has been set up for this account. */
  enrolled: boolean;
  /** This session has passed it. */
  verified: boolean;
}

export interface StaffTwoFactorSetup {
  /** Base32 secret, for typing into the authenticator app by hand. */
  secret: string;
  /** otpauth:// link: opens the authenticator app on the same phone, or shown as a QR code. */
  uri: string;
}

const notStaff = () => new AppError(HttpStatus.FORBIDDEN, 'FORBIDDEN', "You don't have access to this.");
const wrongCode = () =>
  new AppError(HttpStatus.FORBIDDEN, 'WRONG_CODE', "That code isn't right. Check the time on your phone and try the newest code.");

/**
 * The staff second factor (security-controls gap "a second factor for staff"): a code from an
 * authenticator app, asked once per session before any staff tool. The secret is encrypted at
 * rest, a code works only once, and only a super admin can reset someone else's.
 */
@Injectable()
export class StaffTwoFactorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly sessions: SessionService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async status(auth: AuthContext): Promise<StaffTwoFactorStatus> {
    if (!auth.roles.some(isAdminRole)) throw notStaff();
    const row = await this.prisma.staffTotp.findUnique({ where: { userId: auth.userId }, select: { confirmedAt: true } });
    return { required: this.config.staffTwoFactorRequired, enrolled: !!row?.confirmedAt, verified: !!auth.twoFactorAt };
  }

  /**
   * Starts setting up an authenticator app. Before the first setup anyone on staff may do this;
   * replacing an app that's already set up needs this session to have passed the current one.
   */
  async setup(auth: AuthContext, requestId?: string): Promise<StaffTwoFactorSetup> {
    if (!auth.roles.some(isAdminRole)) throw notStaff();
    const secret = newTotpSecret();
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `staff-totp:${auth.userId}`);
      const row = await tx.staffTotp.findUnique({ where: { userId: auth.userId }, select: { confirmedAt: true } });
      if (row?.confirmedAt && !auth.twoFactorAt) {
        throw new AppError(HttpStatus.FORBIDDEN, 'STAFF_2FA_REQUIRED', 'Enter a code from your authenticator app first.', { enrolled: true });
      }
      // A new app replaces the old one only once a code from it is confirmed.
      if (row?.confirmedAt) {
        await tx.staffTotp.update({ where: { userId: auth.userId }, data: { secretEncrypted: this.crypto.encrypt(secret), confirmedAt: null, lastUsedStep: null } });
      } else {
        await tx.staffTotp.upsert({
          where: { userId: auth.userId },
          create: { userId: auth.userId, secretEncrypted: this.crypto.encrypt(secret) },
          update: { secretEncrypted: this.crypto.encrypt(secret), confirmedAt: null, lastUsedStep: null },
        });
      }
      await this.audit.record({ actorType: 'USER', actorUserId: auth.userId, action: 'staff_2fa.setup_started', targetType: 'user', targetId: auth.userId, requestId }, tx);
    });
    const user = await this.prisma.user.findUnique({ where: { id: auth.userId }, select: { preferredName: true } });
    return { secret, uri: totpUri(secret, (user?.preferredName ?? 'Staff').slice(0, 40)) };
  }

  /** Checks a code: confirms a new setup, or passes this session. Either way the session is verified. */
  async verify(auth: AuthContext, code: string, requestId?: string): Promise<StaffTwoFactorStatus> {
    if (!auth.roles.some(isAdminRole)) throw notStaff();
    const outcome = await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `staff-totp:${auth.userId}`);
      const row = await tx.staffTotp.findUnique({ where: { userId: auth.userId } });
      if (!row) {
        throw new AppError(HttpStatus.CONFLICT, 'STAFF_2FA_NOT_SET_UP', 'Set up your authenticator app first.');
      }
      const last = row.lastUsedStep === null ? null : Number(row.lastUsedStep);
      const step = matchTotp(this.crypto.decrypt(row.secretEncrypted), code.trim(), Date.now(), last);
      if (step === null) {
        await this.audit.record({ actorType: 'USER', actorUserId: auth.userId, action: 'staff_2fa.failed', targetType: 'user', targetId: auth.userId, requestId }, tx);
        return 'wrong' as const;
      }
      const now = new Date();
      await tx.staffTotp.update({ where: { userId: auth.userId }, data: { lastUsedStep: BigInt(step), confirmedAt: row.confirmedAt ?? now } });
      await tx.session.update({ where: { id: auth.sessionId }, data: { twoFactorAt: now } });
      await this.audit.record(
        { actorType: 'USER', actorUserId: auth.userId, action: row.confirmedAt ? 'staff_2fa.verified' : 'staff_2fa.enrolled', targetType: 'user', targetId: auth.userId, requestId },
        tx,
      );
      return 'ok' as const;
    });
    // The failure is recorded (committed) before refusing.
    if (outcome === 'wrong') throw wrongCode();
    return { required: this.config.staffTwoFactorRequired, enrolled: true, verified: true };
  }

  /**
   * A super admin resets someone's authenticator app (a lost phone). Their sessions end, so they
   * sign in again and set up a new one. Never their own: that would skip the second factor.
   */
  async reset(actor: AuthContext, userId: string, requestId?: string): Promise<void> {
    if (actor.userId === userId) {
      throw new AppError(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'Another super admin has to reset your authenticator app.');
    }
    await this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({ where: { id: userId }, select: { roles: { select: { role: true } } } });
      // Same answer whether or not the account exists or is staff: no enumeration.
      if (!target || !target.roles.some((r) => isAdminRole(r.role))) {
        throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No staff account found.');
      }
      await tx.staffTotp.deleteMany({ where: { userId } });
      await this.sessions.revokeAll(userId, 'staff_2fa_reset', tx);
      await this.audit.record({ actorType: 'USER', actorUserId: actor.userId, action: 'staff_2fa.reset', targetType: 'user', targetId: userId, requestId }, tx);
    });
  }
}
