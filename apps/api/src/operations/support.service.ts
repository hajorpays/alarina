import { HttpStatus, Injectable } from '@nestjs/common';
import { normalizeEmail, normalizeNigerianPhone, type SignOutReason } from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import { SessionService } from '../auth/session.service';
import { AppError } from '../common/app-error';
import { CryptoService } from '../crypto/crypto.service';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Support sign-out (ADR 0020). A member who lost a phone calls support, who signs them out
 * everywhere by number. The answer is the same whether or not an account uses that number, so
 * support cannot use this to look people up. The audit records which account, if any, was affected.
 */
@Injectable()
export class SupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  async signOutEverywhere(
    agentId: string,
    phoneInput: string,
    reason: SignOutReason,
    requestId?: string,
  ): Promise<void> {
    // The member's phone number or email address (ADR 0023).
    const email = phoneInput.includes('@') ? normalizeEmail(phoneInput) : null;
    const phone = email ? null : normalizeNigerianPhone(phoneInput);
    if (!email && !phone) {
      throw new AppError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'VALIDATION_FAILED',
        'Enter a Nigerian mobile number or an email address.',
      );
    }
    const user = await this.prisma.user.findUnique({
      where: email
        ? { emailHash: this.crypto.lookupHash(email) }
        : { phoneHash: this.crypto.lookupHash(phone!) },
      select: { id: true, status: true },
    });
    // Staff cannot use this on their own account (they can sign out of all devices themselves).
    const target = user && user.status !== 'DELETED' && user.id !== agentId ? user.id : null;
    const revoked = target ? await this.sessions.revokeAll(target, 'support_sign_out') : 0;
    await this.audit.record({
      actorType: 'ADMIN',
      actorUserId: agentId,
      action: 'support.signed_out_everywhere',
      targetType: target ? 'user' : 'none',
      targetId: target ?? undefined,
      metadata: { reason, sessionsRevoked: revoked },
      requestId,
    });
  }
}
