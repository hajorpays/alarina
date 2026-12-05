-- CreateEnum
CREATE TYPE "VerificationProvider" AS ENUM ('MOCK', 'SMILE_ID');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'FAILED', 'EXPIRED', 'REQUIRES_REVIEW');

-- CreateEnum
CREATE TYPE "VerificationReviewReason" AS ENUM ('DOB_MISMATCH', 'PROVIDER_INCONCLUSIVE', 'DUPLICATE_IDENTITY', 'UNDER_18_ON_DOCUMENT');

-- CreateEnum
CREATE TYPE "VerificationDecision" AS ENUM ('APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "RecommendationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'REVOKED');

-- AlterEnum
ALTER TYPE "DisclosureField" ADD VALUE 'RECOMMENDATIONS';

-- CreateTable
CREATE TABLE "verification_records" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "provider" "VerificationProvider" NOT NULL,
    "provider_ref" VARCHAR(120) NOT NULL,
    "status" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "selfie_verified" BOOLEAN NOT NULL DEFAULT false,
    "dob_matches" BOOLEAN,
    "identity_hash" TEXT,
    "result_code" VARCHAR(40),
    "review_reason" "VerificationReviewReason",
    "decision" "VerificationDecision",
    "decision_reason" VARCHAR(40),
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "verification_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recommendations" (
    "id" UUID NOT NULL,
    "participant_id" UUID NOT NULL,
    "recommender_id" UUID NOT NULL,
    "relationship" "NomineeRelationship" NOT NULL,
    "acquaintance" "AcquaintanceDuration",
    "note_encrypted" TEXT,
    "share_note" BOOLEAN NOT NULL DEFAULT false,
    "status" "RecommendationStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responded_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "recommendations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "verification_records_provider_ref_key" ON "verification_records"("provider_ref");

-- CreateIndex
CREATE INDEX "verification_records_user_id_started_at_idx" ON "verification_records"("user_id", "started_at");

-- CreateIndex
CREATE INDEX "verification_records_status_started_at_idx" ON "verification_records"("status", "started_at");

-- CreateIndex
CREATE INDEX "verification_records_identity_hash_idx" ON "verification_records"("identity_hash");

-- CreateIndex
CREATE INDEX "recommendations_recommender_id_idx" ON "recommendations"("recommender_id");

-- CreateIndex
CREATE INDEX "recommendations_participant_id_status_idx" ON "recommendations"("participant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "recommendations_participant_id_recommender_id_key" ON "recommendations"("participant_id", "recommender_id");

-- AddForeignKey
ALTER TABLE "verification_records" ADD CONSTRAINT "verification_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_records" ADD CONSTRAINT "verification_records_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recommendations" ADD CONSTRAINT "recommendations_participant_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recommendations" ADD CONSTRAINT "recommendations_recommender_id_fkey" FOREIGN KEY ("recommender_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── Hand-written integrity rules (ADR 0014) ────────────────────────────────
ALTER TABLE "verification_records"
  ADD CONSTRAINT "verification_review_reason_when_in_review"
    CHECK ("status" <> 'REQUIRES_REVIEW' OR "review_reason" IS NOT NULL),
  ADD CONSTRAINT "verification_completed_unless_pending"
    CHECK (("status" = 'PENDING') = ("completed_at" IS NULL) OR "status" = 'EXPIRED'),
  ADD CONSTRAINT "verification_review_fields_together"
    CHECK (("decision" IS NULL) = ("reviewed_at" IS NULL)
       AND ("decision" IS NULL) = ("decision_reason" IS NULL)),
  ADD CONSTRAINT "verification_selfie_only_when_verified_or_reviewed"
    CHECK (NOT "selfie_verified" OR "status" <> 'PENDING');

ALTER TABLE "recommendations"
  ADD CONSTRAINT "recommendations_not_self" CHECK ("participant_id" <> "recommender_id"),
  ADD CONSTRAINT "recommendations_responded_when_answered"
    CHECK ("status" NOT IN ('ACCEPTED', 'DECLINED') OR "responded_at" IS NOT NULL),
  ADD CONSTRAINT "recommendations_revoked_iff_revoked"
    CHECK (("status" = 'REVOKED') = ("revoked_at" IS NOT NULL)),
  ADD CONSTRAINT "recommendations_share_only_when_accepted"
    CHECK (NOT "share_note" OR "status" = 'ACCEPTED'),
  ADD CONSTRAINT "recommendations_note_only_while_open"
    CHECK ("note_encrypted" IS NULL OR "status" IN ('PENDING', 'ACCEPTED')),
  ADD CONSTRAINT "recommendations_note_length" CHECK (length("note_encrypted") < 4000);
