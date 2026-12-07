/* eslint-disable no-console -- operator CLI: prints counts only, never values */
import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { loadConfig } from '../config/env';
import { CryptoService } from '../crypto/crypto.service';
import { rotateFieldKeys } from '../crypto/rotate-field-keys';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Re-encrypts every encrypted field with the current key (ADR 0050).
 *
 *   1. Add the new key to FIELD_ENCRYPTION_KEYS and set FIELD_ENCRYPTION_KEY_ID to it; deploy.
 *   2. node dist/cli/rotate-field-keys.js   (repeat until it reports reEncrypted 0, failed 0)
 *   3. Remove the old key from FIELD_ENCRYPTION_KEYS (keep FIELD_ENCRYPTION_KEY until nothing is v1).
 *
 * Restored backups still hold old ciphertext: keep retired keys in the secrets store for as long
 * as backups are kept. Prints counts only.
 */
async function main(): Promise<void> {
  if (process.env.NODE_ENV !== 'production' && existsSync('.env')) process.loadEnvFile('.env');
  const config = { ...loadConfig(), runWorkers: false };
  const app = await NestFactory.createApplicationContext(AppModule.forRoot(config), { logger: ['error', 'warn'] });
  const result = await rotateFieldKeys(app.get(PrismaService), app.get(CryptoService));
  await app.close();
  console.log(JSON.stringify({ currentKey: config.secrets.fieldKeyId, ...result }));
  process.exit(result.failed ? 1 : 0);
}

void main();
