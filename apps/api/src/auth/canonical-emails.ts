import { normalizeEmail } from '@alarina/shared';
import type { CryptoService } from '../crypto/crypto.service';
import type { PrismaService } from '../prisma/prisma.service';

export interface CanonicalEmailsResult {
  checked: number;
  /** Rewritten to the inbox's one address (alias removed). */
  updated: number;
  /** Two accounts share one inbox: left exactly as they are for a person to decide. */
  shared: number;
  failed: number;
}

/**
 * Brings stored addresses in line with `normalizeEmail` (one address per inbox). Accounts made
 * before it, with a "+tag" or Gmail dots, are rewritten unless another account already holds that
 * inbox; those pairs are only counted, never merged or changed. Safe to run again. Counts only.
 */
export async function canonicalEmails(prisma: PrismaService, crypto: CryptoService): Promise<CanonicalEmailsResult> {
  const out: CanonicalEmailsResult = { checked: 0, updated: 0, shared: 0, failed: 0 };
  const users = await prisma.user.findMany({ where: { emailEncrypted: { not: null } }, select: { id: true, emailEncrypted: true, emailHash: true } });
  for (const u of users) {
    out.checked++;
    try {
      const stored = crypto.decrypt(u.emailEncrypted!);
      const email = normalizeEmail(stored);
      if (!email) continue;
      const hash = crypto.lookupHash(email);
      if (email === stored && hash === u.emailHash) continue;
      const holder = await prisma.user.findUnique({ where: { emailHash: hash }, select: { id: true } });
      if (holder && holder.id !== u.id) {
        out.shared++;
        continue;
      }
      await prisma.user.update({ where: { id: u.id }, data: { emailHash: hash, emailEncrypted: crypto.encrypt(email) } });
      out.updated++;
    } catch {
      out.failed++;
    }
  }
  return out;
}
