/* eslint-disable no-console -- operator CLI: prints counts only, never values */
import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';
import { loadConfig } from '../config/env';
import { CryptoService } from '../crypto/crypto.service';

/**
 * Encrypts the join-request notes that were stored in plain text (circle_members.note) into
 * circle_members.note_encrypted, then clears the plain copy. Run between the two migrations
 * 20261221090000 and 20261221090100; safe to run again (it only touches rows still in plain text,
 * and does nothing once the plain column is gone). Prints counts only.
 */
async function main(): Promise<void> {
  if (process.env.NODE_ENV !== 'production' && existsSync('.env')) process.loadEnvFile('.env');
  // Just the database and the field key: no app, no workers.
  const crypto = new CryptoService(loadConfig());
  const prisma = new PrismaClient();

  const column = await prisma.$queryRaw<{ n: number }[]>`
    SELECT count(*)::int AS n FROM information_schema.columns
    WHERE table_name = 'circle_members' AND column_name = 'note'`;
  if (!column[0]?.n) {
    console.log(JSON.stringify({ encrypted: 0, note: 'plain column already gone' }));
    await prisma.$disconnect();
    return;
  }

  const rows = await prisma.$queryRaw<{ id: string; note: string }[]>`
    SELECT id, note FROM circle_members WHERE note IS NOT NULL AND note_encrypted IS NULL`;
  let encrypted = 0;
  for (const r of rows) {
    await prisma.$executeRaw`
      UPDATE circle_members SET note_encrypted = ${crypto.encrypt(r.note)}, note = NULL WHERE id = ${r.id}::uuid`;
    encrypted++;
  }
  await prisma.$disconnect();
  console.log(JSON.stringify({ encrypted }));
}

void main();
