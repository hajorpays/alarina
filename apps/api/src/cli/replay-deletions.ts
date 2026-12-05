/* eslint-disable no-console -- operator CLI: prints counts only, never ids */
import 'reflect-metadata';
import { existsSync, readFileSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { loadConfig } from '../config/env';
import { PrivacyService } from '../privacy/privacy.service';

/**
 * Re-applies account deletions after a database restore (docs/operations/restore.md).
 *
 *   node dist/cli/replay-deletions.js <file-of-account-ids>
 *
 * The file holds one account id per line, taken from the `account.deleted` lines of the
 * DeletionLedger log for the period after the backup's timestamp. Each id goes through the same
 * erase path as self-serve deletion; ids already deleted (or unknown) are skipped. Workers are not
 * started. Prints counts only.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function main(): Promise<void> {
  const file = process.argv[2];
  if (!file || !existsSync(file)) {
    console.error('Usage: node dist/cli/replay-deletions.js <file-of-account-ids>');
    process.exit(2);
  }
  const lines = readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const ids = [...new Set(lines)];
  const bad = ids.filter((id) => !UUID.test(id));
  if (bad.length) {
    console.error(`${bad.length} line(s) are not account ids; fix the file and re-run.`);
    process.exit(2);
  }

  if (process.env.NODE_ENV !== 'production' && existsSync('.env')) process.loadEnvFile('.env');
  const config = { ...loadConfig(), runWorkers: false };
  const app = await NestFactory.createApplicationContext(AppModule.forRoot(config), {
    logger: ['error', 'warn', 'log'],
  });
  const privacy = app.get(PrivacyService);
  let erased = 0;
  let skipped = 0;
  let failed = 0;
  for (const id of ids) {
    try {
      if (await privacy.erase(id, 'restore_replay')) erased++;
      else skipped++;
    } catch {
      failed++;
      console.error(`Failed for one id (line ${lines.indexOf(id) + 1}); re-run after fixing.`);
    }
  }
  await app.close();
  console.log(JSON.stringify({ requested: ids.length, erased, skipped, failed }));
  process.exit(failed ? 1 : 0);
}

void main();
