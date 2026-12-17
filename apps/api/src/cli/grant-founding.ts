/* eslint-disable no-console -- operator CLI: prints a count only */
import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { loadConfig } from '../config/env';
import { PlusService } from '../plus/plus.service';

/**
 * Founding members (ADR 0065 §6): when the paywall is first switched on, everyone who joined
 * before the cutoff gets FOUNDING_PLUS_DAYS of Plus. Staff accounts and the App Store review world
 * are skipped. Safe to run again: anyone who already has their founding Plus is left alone.
 *
 *   node dist/cli/grant-founding.js <cutoff>     # e.g. 2027-02-01 (UTC midnight) or a full ISO time
 *
 * Audited per account as `plus.granted` (source FOUNDING). Prints a count only.
 */
async function main(): Promise<void> {
  const arg = process.argv[2];
  const cutoff = arg ? new Date(arg) : null;
  if (!cutoff || Number.isNaN(cutoff.getTime()) || cutoff.getTime() > Date.now() + 86_400_000) {
    console.error('Usage: node dist/cli/grant-founding.js <cutoff date, e.g. 2027-02-01; not in the future>');
    process.exit(2);
  }
  if (process.env.NODE_ENV !== 'production' && existsSync('.env')) process.loadEnvFile('.env');
  const config = { ...loadConfig(), runWorkers: false };
  if (config.plus.foundingDays <= 0) {
    console.error('FOUNDING_PLUS_DAYS is 0: nothing to grant.');
    process.exit(1);
  }
  const app = await NestFactory.createApplicationContext(AppModule.forRoot(config), { logger: ['error', 'warn'] });
  try {
    const granted = await app.get(PlusService).grantFounding(cutoff);
    console.log(JSON.stringify({ cutoff: cutoff.toISOString(), days: config.plus.foundingDays, granted }));
  } finally {
    await app.close();
  }
}

main().catch((e: unknown) => {
  console.error('grant-founding failed:', e instanceof Error ? e.message : 'unknown error');
  process.exit(1);
});
