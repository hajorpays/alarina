/* eslint-disable no-console -- operator CLI: prints a short id, never addresses */
import { existsSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';
import { normalizeEmail } from '@alarina/shared';
import { loadConfig } from '../config/env';
import { CryptoService } from '../crypto/crypto.service';

/**
 * Moves a staff account to another address (ADR 0079: staff need their own inbox).
 *
 *   node dist/cli/move-staff-email.js <current address> <new address>
 *
 * The current address is matched as it was stored, so an old "+alias" still finds its account.
 * Only staff-only accounts (a staff role, no matchmaking profile) move; the new address must be
 * free. Roles, authenticator and history stay. Recorded in the audit log as a SYSTEM action.
 */
async function main() {
  const [fromArg, toArg] = process.argv.slice(2);
  const to = toArg ? normalizeEmail(toArg) : null;
  if (!fromArg || !to) {
    console.error('Usage: node dist/cli/move-staff-email.js <current address> <new address>');
    process.exit(2);
  }
  if (process.env.NODE_ENV !== 'production' && existsSync('.env')) process.loadEnvFile('.env');
  const crypto = new CryptoService(loadConfig());
  const prisma = new PrismaClient();
  try {
    const hashes = [...new Set([fromArg.trim().toLowerCase(), normalizeEmail(fromArg) ?? ''].filter(Boolean).map((e) => crypto.lookupHash(e)))];
    const staff = await prisma.user.findMany({
      where: { emailHash: { in: hashes }, deletedAt: null, roles: { some: {} }, participantProfile: null },
      select: { id: true },
    });
    if (staff.length !== 1) {
      console.error(staff.length ? 'More than one staff account matches. Nothing changed.' : 'No staff account has that address. Nothing changed.');
      process.exit(1);
    }
    const userId = staff[0]!.id;
    const toHash = crypto.lookupHash(to);
    const taken = await prisma.user.findUnique({ where: { emailHash: toHash }, select: { id: true } });
    if (taken && taken.id !== userId) {
      console.error('The new address already belongs to another account. Nothing changed.');
      process.exit(1);
    }
    await prisma.$transaction([
      prisma.user.update({ where: { id: userId }, data: { emailHash: toHash, emailEncrypted: crypto.encrypt(to) } }),
      prisma.auditLog.create({ data: { actorType: 'SYSTEM', action: 'staff.email_moved_cli', targetType: 'user', targetId: userId, metadata: {} } }),
    ]);
    console.log(`Staff account ${userId.slice(0, 8)}… moved. Sign in to the admin dashboard with a code sent to the new address.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e: unknown) => {
  console.error('move-staff-email failed:', e instanceof Error ? e.message : 'unknown error');
  process.exit(1);
});
