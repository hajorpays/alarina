/* eslint-disable no-console -- operator CLI: prints no personal data */
import { existsSync } from 'node:fs';
import { PrismaClient, type Role } from '@prisma/client';
import { normalizeEmail } from '@alarina/shared';
import { loadConfig } from '../config/env';
import { CryptoService } from '../crypto/crypto.service';

/**
 * Gives a staff role to an email address: how the first super admin of a new environment is made
 * (docs/railway.md). After that, super admins manage staff in the admin dashboard.
 *
 *   node dist/cli/grant-staff.js <email> [ROLE]     # ROLE defaults to SUPER_ADMIN
 *
 * The person then signs in to the admin dashboard with an email code sent to that address and
 * sets up their authenticator app. A staff account is staff-only (ADR 0040), so an address that
 * already belongs to a member (one with a matchmaking profile) is refused: use a separate address.
 * Recorded in the audit log as a SYSTEM action.
 */

const STAFF_ROLES: Role[] = ['SUPER_ADMIN', 'OPERATIONS_ADMIN', 'VERIFICATION_REVIEWER', 'SAFETY_REVIEWER', 'SUPPORT_AGENT', 'ANALYST'];

async function main() {
  const [emailArg, roleArg = 'SUPER_ADMIN'] = process.argv.slice(2);
  const email = emailArg ? normalizeEmail(emailArg) : null;
  const role = roleArg.toUpperCase() as Role;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !STAFF_ROLES.includes(role)) {
    console.error(`Usage: node dist/cli/grant-staff.js <email> [${STAFF_ROLES.join('|')}]`);
    process.exit(2);
  }

  if (process.env.NODE_ENV !== 'production' && existsSync('.env')) process.loadEnvFile('.env');
  const config = loadConfig();
  const crypto = new CryptoService(config);
  const prisma = new PrismaClient();
  try {
    const emailHash = crypto.lookupHash(email);
    const existing = await prisma.user.findUnique({
      where: { emailHash },
      select: { id: true, deletedAt: true, participantProfile: { select: { userId: true } } },
    });
    if (existing?.deletedAt) {
      console.error('That address belongs to a deleted account. Use another address.');
      process.exit(1);
    }
    if (existing?.participantProfile) {
      console.error('That address belongs to a member. Staff accounts are staff-only (ADR 0040): use a separate address.');
      process.exit(1);
    }

    const userId = await prisma.$transaction(async (tx) => {
      const user =
        existing ??
        (await tx.user.create({
          data: { emailHash, emailEncrypted: crypto.encrypt(email), ageConfirmedAt: new Date() },
          select: { id: true, deletedAt: true, participantProfile: { select: { userId: true } } },
        }));
      await tx.userRole.upsert({
        where: { userId_role: { userId: user.id, role } },
        update: {},
        create: { userId: user.id, role },
      });
      await tx.auditLog.create({
        data: { actorType: 'SYSTEM', action: 'staff.role_granted_cli', targetType: 'user', targetId: user.id, metadata: { role, created: !existing } },
      });
      return user.id;
    });
    console.log(`${role} granted to account ${userId.slice(0, 8)}… (${existing ? 'existing' : 'new'} account).`);
    console.log('Next: sign in to the admin dashboard with that address and set up the authenticator app.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e: unknown) => {
  console.error('grant-staff failed:', e instanceof Error ? e.message : 'unknown error');
  process.exit(1);
});
