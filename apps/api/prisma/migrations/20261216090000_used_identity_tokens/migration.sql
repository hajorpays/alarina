-- ADR 0050: an Apple identity token signs in once; its hash is kept until it expires.
CREATE TABLE "used_identity_tokens" (
  "token_hash" TEXT NOT NULL,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "used_identity_tokens_pkey" PRIMARY KEY ("token_hash")
);
CREATE INDEX "used_identity_tokens_expires_at_idx" ON "used_identity_tokens"("expires_at");
