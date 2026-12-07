-- ADR 0051: no passwords. Stored hashes and their counters are deleted, not kept "just in case".
ALTER TABLE "users" DROP COLUMN "password_hash",
DROP COLUMN "password_set_at",
DROP COLUMN "failed_password_count",
DROP COLUMN "password_locked_until";

-- Phone app sessions stay signed in while used.
ALTER TABLE "sessions" ADD COLUMN "app" BOOLEAN NOT NULL DEFAULT false;

-- "Confirm it's you" codes, separate from sign-in codes.
ALTER TYPE "OtpPurpose" ADD VALUE 'REAUTH';
