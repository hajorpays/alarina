/* eslint-disable no-console -- operator CLI: prints counts only, never addresses */
import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { canonicalEmails } from '../auth/canonical-emails';
import { loadConfig } from '../config/env';
import { CryptoService } from '../crypto/crypto.service';
import { PrismaService } from '../prisma/prisma.service';

/**
 * One address per inbox for accounts made before it: node dist/cli/canonical-emails.js
 * "shared" counts accounts that share an inbox with another; they are left as they are.
 */
async function main(): Promise<void> {
  if (process.env.NODE_ENV !== 'production' && existsSync('.env')) process.loadEnvFile('.env');
  const config = { ...loadConfig(), runWorkers: false };
  const app = await NestFactory.createApplicationContext(AppModule.forRoot(config), { logger: ['error', 'warn'] });
  const result = await canonicalEmails(app.get(PrismaService), app.get(CryptoService));
  await app.close();
  console.log(JSON.stringify(result));
  process.exit(result.failed ? 1 : 0);
}

void main();
