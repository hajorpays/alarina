import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

/**
 * Applies pending migrations to the dedicated test database (non-destructive; also exercises
 * the migrations). Each test file clears mutable tables itself — see helpers.resetDb.
 *
 * Runs the Prisma CLI through `node` directly rather than `npx`: the npx wrapper can hang or crash
 * on some Windows machines, which stalls the whole run before any test starts. A timeout turns any
 * remaining hang into a clear failure.
 */
export default function globalSetup(): void {
  const url =
    process.env.TEST_DATABASE_URL ??
    'postgresql://alarina:alarina_local_only@localhost:5433/alarina_test?schema=public';
  if (!new URL(url).pathname.endsWith('_test')) {
    throw new Error('Refusing to run integration tests against a database not named *_test');
  }
  const cli = require.resolve('prisma/build/index.js', { paths: [join(__dirname, '..')] });
  execFileSync(process.execPath, [cli, 'migrate', 'deploy'], {
    cwd: join(__dirname, '..'),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
    timeout: 120_000,
  });
}
