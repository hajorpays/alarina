-- CreateEnum
CREATE TYPE "FriendshipStatus" AS ENUM ('PENDING', 'ACCEPTED');

-- CreateEnum
CREATE TYPE "FriendshipSource" AS ENUM ('INVITE', 'REQUEST', 'CIRCLE');

-- AlterEnum
ALTER TYPE "CircleMemberStatus" ADD VALUE 'INVITED';

-- AlterTable
ALTER TABLE "circle_members" ADD COLUMN     "brought_by_id" UUID,
ADD COLUMN     "invited_at" TIMESTAMPTZ(3),
ADD COLUMN     "quiet_entrance" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "circles" ADD COLUMN     "members_browse" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "friend_code" VARCHAR(16);

-- CreateTable
CREATE TABLE "friendships" (
    "id" UUID NOT NULL,
    "low_id" UUID NOT NULL,
    "high_id" UUID NOT NULL,
    "asked_by_id" UUID NOT NULL,
    "status" "FriendshipStatus" NOT NULL DEFAULT 'PENDING',
    "source" "FriendshipSource" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accepted_at" TIMESTAMPTZ(3),

    CONSTRAINT "friendships_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "friendships_high_id_status_idx" ON "friendships"("high_id", "status");

-- CreateIndex
CREATE INDEX "friendships_low_id_status_idx" ON "friendships"("low_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "friendships_low_id_high_id_key" ON "friendships"("low_id", "high_id");

-- CreateIndex
CREATE UNIQUE INDEX "users_friend_code_key" ON "users"("friend_code");

-- AddForeignKey
ALTER TABLE "friendships" ADD CONSTRAINT "friendships_low_id_fkey" FOREIGN KEY ("low_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "friendships" ADD CONSTRAINT "friendships_high_id_fkey" FOREIGN KEY ("high_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "friendships" ADD CONSTRAINT "friendships_asked_by_id_fkey" FOREIGN KEY ("asked_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "circle_members" ADD CONSTRAINT "circle_members_brought_by_id_fkey" FOREIGN KEY ("brought_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Each pair is stored once, lower id first, and never with oneself (ADR 0032).
ALTER TABLE "friendships" ADD CONSTRAINT "friendships_ordered_pair" CHECK ("low_id" < "high_id");
ALTER TABLE "friendships" ADD CONSTRAINT "friendships_asker_in_pair" CHECK ("asked_by_id" = "low_id" OR "asked_by_id" = "high_id");

-- Carry over the first circles model: a recommender and each active member already know each other.
INSERT INTO "friendships" ("id", "low_id", "high_id", "asked_by_id", "status", "source", "created_at", "accepted_at")
SELECT gen_random_uuid(), LEAST(c."owner_id", m."user_id"), GREATEST(c."owner_id", m."user_id"), c."owner_id", 'ACCEPTED', 'CIRCLE', now(), now()
FROM "circle_members" m
JOIN "circles" c ON c."id" = m."circle_id"
WHERE m."status" = 'ACTIVE' AND m."user_id" <> c."owner_id"
ON CONFLICT ("low_id", "high_id") DO NOTHING;
