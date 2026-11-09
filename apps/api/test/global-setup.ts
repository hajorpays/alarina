import { execSync } from 'node:child_process';
import { join } from 'node:path';

/**
 * Applies pending migrations to the dedicated test database (non-destructive; also exercises
 * the migrations). Each test file clears mutable tables itself — see helpers.resetDb.
 */
export default function globalSetup(): void {
  const url =
    process.env.TEST_DATABASE_URL ??
    'postgresql://alarina:alarina_local_only@localhost:5433/alarina_test?schema=public';
  if (!new URL(url).pathname.endsWith('_test')) {
    throw new Error('Refusing to run integration tests against a database not named *_test');
  }
  execSync('npx prisma migrate deploy', {
    cwd: join(__dirname, '..'),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  });
}
