-- CreateEnum
CREATE TYPE "AppealStatus" AS ENUM ('RECEIVED', 'DECISION_KEPT', 'DECISION_REVERSED');

-- CreateEnum
CREATE TYPE "FeedbackTopic" AS ENUM ('INVITATIONS', 'INTRODUCTIONS', 'MESSAGING', 'PRIVACY', 'OVERALL');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationKind" ADD VALUE 'VERIFICATION_EXPIRING';
ALTER TYPE "NotificationKind" ADD VALUE 'APPEAL_DECIDED';

-- CreateTable
CREATE TABLE "safety_appeals" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "incident_id" UUID NOT NULL,
    "details_encrypted" TEXT,
    "status" "AppealStatus" NOT NULL DEFAULT 'RECEIVED',
    "reviewer_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "safety_appeals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feedback" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "topic" "FeedbackTopic" NOT NULL,
    "rating" SMALLINT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "feedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "safety_appeals_status_created_at_idx" ON "safety_appeals"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "safety_appeals_incident_id_key" ON "safety_appeals"("incident_id");

-- CreateIndex
CREATE INDEX "feedback_created_at_idx" ON "feedback"("created_at");

-- CreateIndex
CREATE INDEX "feedback_user_id_created_at_idx" ON "feedback"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "safety_appeals" ADD CONSTRAINT "safety_appeals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "safety_appeals" ADD CONSTRAINT "safety_appeals_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "safety_incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "safety_appeals" ADD CONSTRAINT "safety_appeals_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Ratings are 1-5 only.
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_rating_range" CHECK ("rating" BETWEEN 1 AND 5);
