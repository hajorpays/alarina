-- ADR 0029: email + password and Google sign-in (product owner, 2026-11-17).
ALTER TABLE "users" ADD COLUMN "password_hash" TEXT;
ALTER TABLE "users" ADD COLUMN "password_set_at" TIMESTAMPTZ(3);
ALTER TABLE "users" ADD COLUMN "failed_password_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "users" ADD COLUMN "password_locked_until" TIMESTAMPTZ(3);
ALTER TABLE "users" ADD COLUMN "google_sub_hash" TEXT;
CREATE UNIQUE INDEX "users_google_sub_hash_key" ON "users"("google_sub_hash");

CREATE TABLE "pending_google_sign_ins" (
    "id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "google_sub_hash" TEXT NOT NULL,
    "email_hash" TEXT NOT NULL,
    "email_encrypted" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "pending_google_sign_ins_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "pending_google_sign_ins_token_hash_key" ON "pending_google_sign_ins"("token_hash");
CREATE INDEX "pending_google_sign_ins_expires_at_idx" ON "pending_google_sign_ins"("expires_at");
