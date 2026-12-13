-- App Store guideline 5.1.1(v): Sign in with Apple refresh tokens, kept only to revoke them when an
-- account is deleted. Keyed by the hashed Apple account id; the token is encrypted.
CREATE TABLE "apple_tokens" (
    "sub_hash" TEXT NOT NULL,
    "refresh_encrypted" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "apple_tokens_pkey" PRIMARY KEY ("sub_hash")
);
