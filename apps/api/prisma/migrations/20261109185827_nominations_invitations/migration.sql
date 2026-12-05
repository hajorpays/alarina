-- CreateEnum
CREATE TYPE "NomineeRelationship" AS ENUM ('FRIEND', 'FAMILY', 'COLLEAGUE', 'CLASSMATE', 'FAITH_COMMUNITY', 'NEIGHBOUR', 'OTHER');

-- CreateEnum
CREATE TYPE "AcquaintanceDuration" AS ENUM ('LESS_THAN_1_YEAR', 'ONE_TO_3_YEARS', 'THREE_TO_10_YEARS', 'MORE_THAN_10_YEARS');

-- CreateEnum
CREATE TYPE "InvitationChannel" AS ENUM ('WHATSAPP_LINK', 'SMS');

-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "SuppressionReason" AS ENUM ('NOMINEE_OPT_OUT');

-- CreateTable
CREATE TABLE "nominations" (
    "id" UUID NOT NULL,
    "nominator_id" UUID NOT NULL,
    "contact_hash" TEXT NOT NULL,
    "nominee_name_encrypted" TEXT,
    "contact_encrypted" TEXT,
    "message_encrypted" TEXT,
    "relationship" "NomineeRelationship" NOT NULL,
    "acquaintance" "AcquaintanceDuration",
    "redacted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "nominations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invitations" (
    "id" UUID NOT NULL,
    "nomination_id" UUID NOT NULL,
    "channel" "InvitationChannel" NOT NULL,
    "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
    "token_hash" TEXT,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "send_count" INTEGER NOT NULL DEFAULT 0,
    "last_sent_at" TIMESTAMPTZ(3),
    "first_viewed_at" TIMESTAMPTZ(3),
    "responded_at" TIMESTAMPTZ(3),
    "closed_at" TIMESTAMPTZ(3),
    "accepted_user_id" UUID,
    "share_joined_with_nominator" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contact_suppressions" (
    "contact_hash" TEXT NOT NULL,
    "reason" "SuppressionReason" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contact_suppressions_pkey" PRIMARY KEY ("contact_hash")
);

-- CreateIndex
CREATE INDEX "nominations_nominator_id_created_at_idx" ON "nominations"("nominator_id", "created_at");

-- CreateIndex
CREATE INDEX "nominations_contact_hash_created_at_idx" ON "nominations"("contact_hash", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_nomination_id_key" ON "invitations"("nomination_id");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_token_hash_key" ON "invitations"("token_hash");

-- CreateIndex
CREATE INDEX "invitations_status_expires_at_idx" ON "invitations"("status", "expires_at");

-- CreateIndex
CREATE INDEX "invitations_status_closed_at_idx" ON "invitations"("status", "closed_at");

-- AddForeignKey
ALTER TABLE "nominations" ADD CONSTRAINT "nominations_nominator_id_fkey" FOREIGN KEY ("nominator_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_nomination_id_fkey" FOREIGN KEY ("nomination_id") REFERENCES "nominations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_accepted_user_id_fkey" FOREIGN KEY ("accepted_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Integrity guards that Prisma cannot express.
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_send_count_non_negative" CHECK ("send_count" >= 0);
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_closed_iff_not_pending"
  CHECK (("status" = 'PENDING') = ("closed_at" IS NULL));
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_accepted_has_response"
  CHECK ("status" <> 'ACCEPTED' OR "responded_at" IS NOT NULL);
