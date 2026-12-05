/*
  Warnings:

  - The primary key for the `profile_photos` table will be changed. If it partially fails, the table could be left without primary key constraint.

*/
-- CreateEnum
CREATE TYPE "CircleMemberStatus" AS ENUM ('REQUESTED', 'ACTIVE', 'DECLINED', 'REMOVED', 'LEFT');

-- CreateEnum
CREATE TYPE "CircleVouch" AS ENUM ('KNOWN_PERSONALLY', 'THROUGH_FRIEND');

-- CreateEnum
CREATE TYPE "InterestSource" AS ENUM ('PASS', 'SPOTLIGHT');

-- CreateEnum
CREATE TYPE "InterestStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'PASSED');

-- AlterEnum
ALTER TYPE "ProposalType" ADD VALUE 'CIRCLE_MATCH';

-- AlterTable
ALTER TABLE "participant_profiles" ADD COLUMN     "bio" VARCHAR(300);

-- AlterTable
ALTER TABLE "profile_photos" DROP CONSTRAINT "profile_photos_pkey",
ADD COLUMN     "position" INTEGER NOT NULL DEFAULT 0,
ADD CONSTRAINT "profile_photos_pkey" PRIMARY KEY ("user_id", "position");

-- CreateTable
CREATE TABLE "circles" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "bio" VARCHAR(280),
    "listed" BOOLEAN NOT NULL DEFAULT false,
    "state" "NigerianState",
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "circles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "circle_members" (
    "id" UUID NOT NULL,
    "circle_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "CircleMemberStatus" NOT NULL DEFAULT 'REQUESTED',
    "vouch" "CircleVouch",
    "show_in_circle" BOOLEAN NOT NULL DEFAULT false,
    "spotlight_opt_in" BOOLEAN NOT NULL DEFAULT false,
    "note" VARCHAR(280),
    "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "joined_at" TIMESTAMPTZ(3),
    "decided_at" TIMESTAMPTZ(3),

    CONSTRAINT "circle_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "circle_passes" (
    "id" UUID NOT NULL,
    "circle_id" UUID NOT NULL,
    "seeker_id" UUID NOT NULL,
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "circle_passes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "interests" (
    "id" UUID NOT NULL,
    "from_id" UUID NOT NULL,
    "to_id" UUID NOT NULL,
    "circle_id" UUID NOT NULL,
    "source" "InterestSource" NOT NULL,
    "status" "InterestStatus" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "responded_at" TIMESTAMPTZ(3),
    "proposal_id" UUID,

    CONSTRAINT "interests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "spotlights" (
    "id" UUID NOT NULL,
    "circle_id" UUID NOT NULL,
    "seeker_id" UUID NOT NULL,
    "sent_count" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "spotlights_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "circles_owner_id_key" ON "circles"("owner_id");

-- CreateIndex
CREATE INDEX "circles_listed_state_idx" ON "circles"("listed", "state");

-- CreateIndex
CREATE INDEX "circle_members_user_id_status_idx" ON "circle_members"("user_id", "status");

-- CreateIndex
CREATE INDEX "circle_members_circle_id_status_idx" ON "circle_members"("circle_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "circle_members_circle_id_user_id_key" ON "circle_members"("circle_id", "user_id");

-- CreateIndex
CREATE INDEX "circle_passes_seeker_id_expires_at_idx" ON "circle_passes"("seeker_id", "expires_at");

-- CreateIndex
CREATE INDEX "circle_passes_circle_id_idx" ON "circle_passes"("circle_id");

-- CreateIndex
CREATE UNIQUE INDEX "interests_proposal_id_key" ON "interests"("proposal_id");

-- CreateIndex
CREATE INDEX "interests_to_id_status_idx" ON "interests"("to_id", "status");

-- CreateIndex
CREATE INDEX "interests_from_id_created_at_idx" ON "interests"("from_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "interests_from_id_to_id_key" ON "interests"("from_id", "to_id");

-- CreateIndex
CREATE INDEX "spotlights_seeker_id_created_at_idx" ON "spotlights"("seeker_id", "created_at");

-- CreateIndex
CREATE INDEX "spotlights_circle_id_created_at_idx" ON "spotlights"("circle_id", "created_at");

-- AddForeignKey
ALTER TABLE "circles" ADD CONSTRAINT "circles_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "circle_members" ADD CONSTRAINT "circle_members_circle_id_fkey" FOREIGN KEY ("circle_id") REFERENCES "circles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "circle_members" ADD CONSTRAINT "circle_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "circle_passes" ADD CONSTRAINT "circle_passes_circle_id_fkey" FOREIGN KEY ("circle_id") REFERENCES "circles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "circle_passes" ADD CONSTRAINT "circle_passes_seeker_id_fkey" FOREIGN KEY ("seeker_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interests" ADD CONSTRAINT "interests_from_id_fkey" FOREIGN KEY ("from_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interests" ADD CONSTRAINT "interests_to_id_fkey" FOREIGN KEY ("to_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interests" ADD CONSTRAINT "interests_circle_id_fkey" FOREIGN KEY ("circle_id") REFERENCES "circles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spotlights" ADD CONSTRAINT "spotlights_circle_id_fkey" FOREIGN KEY ("circle_id") REFERENCES "circles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spotlights" ADD CONSTRAINT "spotlights_seeker_id_fkey" FOREIGN KEY ("seeker_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Up to six photos per person (ADR 0031).
ALTER TABLE "profile_photos" ADD CONSTRAINT "profile_photos_position_range" CHECK ("position" BETWEEN 0 AND 5);

-- Nobody can show interest in themselves.
ALTER TABLE "interests" ADD CONSTRAINT "interests_not_self" CHECK ("from_id" <> "to_id");
