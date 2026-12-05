-- ADR 0023: accounts can sign in with an email code. Additive for existing rows:
-- every current user keeps their phone; nothing is backfilled.

ALTER TABLE "users" ALTER COLUMN "phone_hash" DROP NOT NULL;
ALTER TABLE "users" ALTER COLUMN "phone_encrypted" DROP NOT NULL;
ALTER TABLE "users" ADD COLUMN "email_hash" TEXT;
ALTER TABLE "users" ADD COLUMN "email_encrypted" TEXT;
ALTER TABLE "users" ADD COLUMN "email_verified_at" TIMESTAMPTZ(3);
CREATE UNIQUE INDEX "users_email_hash_key" ON "users"("email_hash");
ALTER TABLE "users" ADD CONSTRAINT "users_has_contact"
  CHECK ("phone_hash" IS NOT NULL OR "email_hash" IS NOT NULL);

ALTER TABLE "otp_challenges" RENAME COLUMN "phone_hash" TO "contact_hash";
ALTER INDEX "otp_challenges_phone_hash_created_at_idx" RENAME TO "otp_challenges_contact_hash_created_at_idx";
