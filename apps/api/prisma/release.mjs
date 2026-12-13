#!/usr/bin/env node
/**
 * Release step for a deployed database (ADR 0050, ADR 0059). Runs as its own short-lived Railway
 * service ("migrate"), so the running API never holds anything stronger than the rows-only role.
 *
 * 1. Roles (only when BOOTSTRAP_DATABASE_URL is set, i.e. the Postgres superuser URL): creates or
 *    updates alarina_migrator and alarina_app with the passwords given, hands the public schema
 *    to the migrator and sets default privileges. Safe to run again. Remove
 *    BOOTSTRAP_DATABASE_URL from the service afterwards; it is not needed for later releases.
 * 2. Migrations: `prisma migrate deploy` as alarina_migrator (MIGRATION_DATABASE_URL).
 * 3. Grants: rows only for alarina_app on every table, never UPDATE/DELETE on audit_logs and no
 *    access to Prisma's migration history (infra/postgres/roles.sql says the same).
 *
 * Nothing secret is printed: SQL goes to Prisma on stdin, and errors are reported without URLs.
 */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const prisma = join(root, 'node_modules', '.bin', 'prisma');
const schema = join(here, 'schema.prisma');

function need(name) {
  const v = process.env[name];
  if (!v) fail(`${name} is not set.`);
  return v;
}
function fail(message) {
  console.error(`release: ${message}`);
  process.exit(1);
}
/** A SQL string literal. */
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;

function run(step, args, { input, env } = {}) {
  console.log(`release: ${step}…`);
  const res = spawnSync(prisma, args, {
    cwd: root,
    input,
    env: { ...process.env, ...env },
    stdio: [input === undefined ? 'inherit' : 'pipe', 'inherit', 'inherit'],
    shell: process.platform === 'win32',
  });
  if (res.status !== 0) fail(`${step} failed (exit ${res.status ?? res.signal}).`);
}

const migrationUrl = need('MIGRATION_DATABASE_URL');

const bootstrapUrl = process.env.BOOTSTRAP_DATABASE_URL;
if (bootstrapUrl) {
  const appPassword = need('APP_DB_PASSWORD');
  const migratorPassword = need('MIGRATOR_DB_PASSWORD');
  if (appPassword.length < 24 || migratorPassword.length < 24) fail('Database role passwords need at least 24 characters.');
  const sql = `
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'alarina_migrator') THEN
    CREATE ROLE alarina_migrator LOGIN PASSWORD ${lit(migratorPassword)};
  ELSE
    ALTER ROLE alarina_migrator LOGIN PASSWORD ${lit(migratorPassword)};
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'alarina_app') THEN
    CREATE ROLE alarina_app LOGIN PASSWORD ${lit(appPassword)};
  ELSE
    ALTER ROLE alarina_app LOGIN PASSWORD ${lit(appPassword)};
  END IF;
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO alarina_migrator, alarina_app', current_database());
END
$$;
ALTER SCHEMA public OWNER TO alarina_migrator;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO alarina_app;
ALTER DEFAULT PRIVILEGES FOR ROLE alarina_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO alarina_app;
ALTER DEFAULT PRIVILEGES FOR ROLE alarina_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO alarina_app;
`;
  run('database roles', ['db', 'execute', '--stdin', '--url', bootstrapUrl], { input: sql });
}

run('migrations', ['migrate', 'deploy', '--schema', schema], { env: { DATABASE_URL: migrationUrl } });

run(
  'grants',
  ['db', 'execute', '--stdin', '--url', migrationUrl],
  {
    input: `
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO alarina_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO alarina_app;
REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM alarina_app;
REVOKE ALL ON _prisma_migrations FROM alarina_app;
`,
  },
);

console.log('release: done.');
