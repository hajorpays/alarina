-- ADR 0035: Sign in with Apple.
CREATE TYPE "SocialProvider" AS ENUM ('GOOGLE', 'APPLE');
ALTER TABLE "users" ADD COLUMN "apple_sub_hash" TEXT;
CREATE UNIQUE INDEX "users_apple_sub_hash_key" ON "users"("apple_sub_hash");
ALTER TABLE "pending_google_sign_ins" ADD COLUMN "provider" "SocialProvider" NOT NULL DEFAULT 'GOOGLE';
