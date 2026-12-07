-- ADR 0055: a coordinator sets up a friend's profile; the friend says yes by email.
ALTER TYPE "ConsentSource" ADD VALUE 'HOSTED_PROFILE';

ALTER TABLE "users" ADD COLUMN "hosted_at" TIMESTAMPTZ(3);

CREATE TABLE "profile_drafts" (
    "id" UUID NOT NULL,
    "coordinator_id" UUID NOT NULL,
    "circle_id" UUID NOT NULL,
    "nomination_id" UUID,
    "photo_encrypted" TEXT NOT NULL,
    "photo_width" INTEGER NOT NULL,
    "photo_height" INTEGER NOT NULL,
    "hosted_user_id" UUID,
    "shown_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3),
    "claimed_at" TIMESTAMPTZ(3),
    "closed_at" TIMESTAMPTZ(3),
    "last_digest_at" TIMESTAMPTZ(3),
    "manage_token_hash" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "profile_drafts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "profile_drafts_nomination_id_key" ON "profile_drafts"("nomination_id");
CREATE UNIQUE INDEX "profile_drafts_hosted_user_id_key" ON "profile_drafts"("hosted_user_id");
CREATE UNIQUE INDEX "profile_drafts_manage_token_hash_key" ON "profile_drafts"("manage_token_hash");
CREATE INDEX "profile_drafts_coordinator_id_created_at_idx" ON "profile_drafts"("coordinator_id", "created_at");
CREATE INDEX "profile_drafts_circle_id_idx" ON "profile_drafts"("circle_id");

ALTER TABLE "profile_drafts" ADD CONSTRAINT "profile_drafts_coordinator_id_fkey" FOREIGN KEY ("coordinator_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "profile_drafts" ADD CONSTRAINT "profile_drafts_circle_id_fkey" FOREIGN KEY ("circle_id") REFERENCES "circles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "profile_drafts" ADD CONSTRAINT "profile_drafts_nomination_id_fkey" FOREIGN KEY ("nomination_id") REFERENCES "nominations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "profile_drafts" ADD CONSTRAINT "profile_drafts_hosted_user_id_fkey" FOREIGN KEY ("hosted_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
