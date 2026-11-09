/**
 * Local/staging seed data. ALL PEOPLE BELOW ARE FICTIONAL. Never add real personal data.
 * Phone numbers use the +234 800 000 00xx block for test fixtures; the mock SMS provider
 * never sends real messages.
 */
import { existsSync } from 'node:fs';
import { PrismaClient, type Role } from '@prisma/client';
import { loadConfig } from '../src/config/env';
import { CryptoService } from '../src/crypto/crypto.service';

if (existsSync('.env')) process.loadEnvFile('.env');
const config = loadConfig();
if (config.isProduction) throw new Error('Refusing to seed a production environment.');

const prisma = new PrismaClient();
const crypto = new CryptoService(config);

const people: { phone: string; preferredName: string; roles: Role[] }[] = [
  {
    phone: process.env.SEED_SUPER_ADMIN_PHONE ?? '+2348000000001',
    preferredName: 'Ifeoma (Ops Lead)',
    roles: ['MATCHMAKER', 'SUPER_ADMIN'],
  },
  { phone: '+2348000000002', preferredName: 'Adaeze', roles: ['MATCHMAKER'] },
  { phone: '+2348000000003', preferredName: 'Tunde', roles: ['MATCHMAKER'] },
  { phone: '+2348000000004', preferredName: 'Zainab', roles: ['MATCHMAKER'] },
  {
    phone: '+2348000000005',
    preferredName: 'Chinedu (Support)',
    roles: ['MATCHMAKER', 'SUPPORT_AGENT'],
  },
];

async function main(): Promise<void> {
  for (const p of people) {
    const phoneHash = crypto.lookupHash(p.phone);
    const user = await prisma.user.upsert({
      where: { phoneHash },
      update: { preferredName: p.preferredName },
      create: {
        phoneHash,
        phoneEncrypted: crypto.encrypt(p.phone),
        phoneVerifiedAt: new Date(),
        ageConfirmedAt: new Date(),
        preferredName: p.preferredName,
        consents: {
          create: {
            type: 'ACCOUNT_REGISTRATION',
            status: 'GRANTED',
            policyVersion: config.policy.combined,
            source: 'WEB_SIGN_IN',
          },
        },
      },
    });
    for (const role of p.roles) {
      await prisma.userRole.upsert({
        where: { userId_role: { userId: user.id, role } },
        update: {},
        create: { userId: user.id, role },
      });
    }
  }
  await prisma.featureFlag.upsert({
    where: { key: 'platform_discovery' },
    update: {},
    create: {
      key: 'platform_discovery',
      enabled: false,
      description: 'Platform-wide candidate discovery (Phase 5). Off until matching ships.',
    },
  });
  process.stdout.write(`Seeded ${people.length} fictional users.\n`);
}

main()
  .catch((e: unknown) => {
    process.stderr.write(`Seed failed: ${e instanceof Error ? e.message : String(e)}\n`);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
