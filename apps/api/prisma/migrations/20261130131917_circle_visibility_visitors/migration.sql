-- CreateEnum
CREATE TYPE "CircleVisibility" AS ENUM ('PRIVATE', 'FRIENDS', 'PUBLIC');

-- CreateEnum
CREATE TYPE "VisitorPassMode" AS ENUM ('OFF', 'AUTO', 'ASK');

-- CreateEnum
CREATE TYPE "EntryRequirement" AS ENUM ('EMAIL_VERIFIED', 'ID_VERIFIED', 'PROFILE_COMPLETE', 'INTENTION_SET', 'SAME_STATE');

-- CreateEnum
CREATE TYPE "VisitRequestStatus" AS ENUM ('PENDING', 'GRANTED', 'DISMISSED');

-- AlterTable
ALTER TABLE "circle_members" ADD COLUMN     "show_to_visitors" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "circle_passes" ADD COLUMN     "visitor" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "circles" ADD COLUMN     "requirements" "EntryRequirement"[],
ADD COLUMN     "visibility" "CircleVisibility" NOT NULL DEFAULT 'FRIENDS',
ADD COLUMN     "visitor_passes" "VisitorPassMode" NOT NULL DEFAULT 'AUTO';

-- CreateTable
CREATE TABLE "circle_visit_requests" (
    "id" UUID NOT NULL,
    "circle_id" UUID NOT NULL,
    "seeker_id" UUID NOT NULL,
    "status" "VisitRequestStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ(3),

    CONSTRAINT "circle_visit_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "circle_visit_requests_circle_id_status_idx" ON "circle_visit_requests"("circle_id", "status");

-- CreateIndex
CREATE INDEX "circle_visit_requests_seeker_id_created_at_idx" ON "circle_visit_requests"("seeker_id", "created_at");

-- AddForeignKey
ALTER TABLE "circle_visit_requests" ADD CONSTRAINT "circle_visit_requests_circle_id_fkey" FOREIGN KEY ("circle_id") REFERENCES "circles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "circle_visit_requests" ADD CONSTRAINT "circle_visit_requests_seeker_id_fkey" FOREIGN KEY ("seeker_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Listed circles were the public ones; everything else is seen by friends (ADR 0032).
UPDATE "circles" SET "visibility" = 'PUBLIC' WHERE "listed" = true;
