-- ADR 0030: guest matchmakers nominate without creating an account (product owner, 2026-11-17).
ALTER TYPE "OtpPurpose" ADD VALUE 'GUEST_ACTION';
ALTER TYPE "ConsentType" ADD VALUE 'GUEST_MATCHMAKER';
ALTER TYPE "ConsentSource" ADD VALUE 'GUEST_NOMINATION';

ALTER TABLE "users" ADD COLUMN "guest_at" TIMESTAMPTZ(3);
CREATE INDEX "users_guest_at_idx" ON "users"("guest_at") WHERE "guest_at" IS NOT NULL;

ALTER TABLE "nominations" ADD COLUMN "guest_manage_token_hash" TEXT;
CREATE UNIQUE INDEX "nominations_guest_manage_token_hash_key" ON "nominations"("guest_manage_token_hash");
