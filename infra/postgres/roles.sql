-- Least-privilege database roles for staging and production (ADR 0050). Run once as the Railway
-- Postgres superuser (postgres), then give the API only alarina_app. Passwords come from the secrets manager:
--   psql "$MASTER_URL" -v app_password="'...'" -v migrator_password="'...'" -f infra/postgres/roles.sql
--
-- alarina_migrator owns the schema and runs `prisma migrate deploy` (one-off task only).
-- alarina_app is what the running API uses: read and write rows, nothing else. It can't change
-- or drop tables, can't TRUNCATE, and can't UPDATE or DELETE audit logs (the trigger also refuses).

CREATE ROLE alarina_migrator LOGIN PASSWORD :migrator_password;
CREATE ROLE alarina_app LOGIN PASSWORD :app_password;

GRANT CONNECT ON DATABASE alarina TO alarina_migrator, alarina_app;
ALTER SCHEMA public OWNER TO alarina_migrator;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO alarina_app;

-- Rows only, for tables the migrator creates now and later.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO alarina_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO alarina_app;
ALTER DEFAULT PRIVILEGES FOR ROLE alarina_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO alarina_app;
ALTER DEFAULT PRIVILEGES FOR ROLE alarina_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO alarina_app;

-- Audit logs are append-only from the application (CLAUDE.md §8, invariant 11).
REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM alarina_app;
-- Prisma's migration history is the migrator's business.
REVOKE ALL ON _prisma_migrations FROM alarina_app;

-- After a migration adds a table, re-run the audit_logs and _prisma_migrations REVOKEs only if a
-- migration recreated them; default privileges cover new tables.
