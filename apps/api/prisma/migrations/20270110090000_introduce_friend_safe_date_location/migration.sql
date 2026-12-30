-- ADR 0080: Introduce a Friend (friend chats) and Safe Date location for the safety friend.
ALTER TYPE "FriendshipSource" ADD VALUE 'INTRODUCTION';
ALTER TYPE "MessageKind" ADD VALUE 'INTRODUCTION';

CREATE TYPE "FriendIntroductionStatus" AS ENUM ('ASKED', 'SENT', 'ACCEPTED', 'ENDED');

ALTER TABLE "friendships" ADD COLUMN "introduced_by_id" UUID;
ALTER TABLE "friendships" ADD CONSTRAINT "friendships_introduced_by_id_fkey" FOREIGN KEY ("introduced_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "date_plan_shares" ADD COLUMN "location_encrypted" TEXT,
ADD COLUMN "location_at" TIMESTAMPTZ(3);

CREATE TABLE "friend_introductions" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "introducer_id" UUID NOT NULL,
    "to_id" UUID NOT NULL,
    "friend_id" UUID NOT NULL,
    "status" "FriendIntroductionStatus" NOT NULL DEFAULT 'ASKED',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answered_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "friend_introductions_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "friend_introductions_introducer_id_status_idx" ON "friend_introductions"("introducer_id", "status");
CREATE INDEX "friend_introductions_to_id_friend_id_status_idx" ON "friend_introductions"("to_id", "friend_id", "status");
CREATE INDEX "friend_introductions_status_ends_at_idx" ON "friend_introductions"("status", "ends_at");
ALTER TABLE "friend_introductions" ADD CONSTRAINT "friend_introductions_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "friend_introductions" ADD CONSTRAINT "friend_introductions_introducer_id_fkey" FOREIGN KEY ("introducer_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "friend_introductions" ADD CONSTRAINT "friend_introductions_to_id_fkey" FOREIGN KEY ("to_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "friend_introductions" ADD CONSTRAINT "friend_introductions_friend_id_fkey" FOREIGN KEY ("friend_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
