import type { Invitation, InvitationStatus, Nomination } from '@prisma/client';
import { nominatorVisibleStatus, type NominationSummary } from '@alarina/shared';
import type { AppConfig } from '../config/env';
import type { CryptoService } from '../crypto/crypto.service';

const DAY_MS = 86_400_000;

/** Expiry is enforced at read time — the maintenance job only tidies stored state. */
export function effectiveStatus(
  inv: Pick<Invitation, 'status' | 'expiresAt'>,
  now: Date,
): InvitationStatus {
  return inv.status === 'PENDING' && inv.expiresAt <= now ? 'EXPIRED' : inv.status;
}

export function resendAvailableAt(
  inv: Pick<Invitation, 'status' | 'expiresAt' | 'sendCount' | 'lastSentAt'>,
  config: AppConfig,
  now: Date,
): { canResend: boolean; availableAt: Date | null } {
  const { maxSends, resendAfterDays } = config.invitations;
  if (
    effectiveStatus(inv, now) !== 'PENDING' ||
    inv.sendCount < 1 ||
    inv.sendCount >= maxSends ||
    !inv.lastSentAt
  ) {
    return { canResend: false, availableAt: null };
  }
  const at = new Date(inv.lastSentAt.getTime() + resendAfterDays * DAY_MS);
  return at <= now ? { canResend: true, availableAt: null } : { canResend: false, availableAt: at };
}

/** The only shape a nominator ever receives. Contains no phone number and no decline signal. */
export function toNominationSummary(
  n: Nomination & { invitation: Invitation | null },
  crypto: CryptoService,
  config: AppConfig,
  now = new Date(),
): NominationSummary {
  const inv = n.invitation!;
  const status = effectiveStatus(inv, now);
  const resend = resendAvailableAt(inv, config, now);
  return {
    id: n.id,
    nomineeName: n.nomineeNameEncrypted ? crypto.decrypt(n.nomineeNameEncrypted) : null,
    relationship: n.relationship,
    channel: inv.channel,
    status: nominatorVisibleStatus(status, inv.shareJoinedWithNominator),
    createdAt: n.createdAt.toISOString(),
    expiresAt: inv.expiresAt.toISOString(),
    canResend: resend.canResend,
    resendAvailableAt: resend.availableAt?.toISOString() ?? null,
    canWithdraw: status === 'PENDING',
  };
}
