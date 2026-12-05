-- ADR 0036: friends can chat. A conversation is either a match (has a proposal) or between two
-- mutual friends (has a friend key); never both, never neither.
CREATE TYPE "ConversationKind" AS ENUM ('MATCH', 'FRIEND');

ALTER TABLE "conversations" ADD COLUMN "kind" "ConversationKind" NOT NULL DEFAULT 'MATCH';
ALTER TABLE "conversations" ADD COLUMN "friend_key" TEXT;
ALTER TABLE "conversations" ALTER COLUMN "proposal_id" DROP NOT NULL;

CREATE UNIQUE INDEX "conversations_friend_key_key" ON "conversations"("friend_key");

ALTER TABLE "conversations"
  ADD CONSTRAINT "conversations_kind_source"
    CHECK (
      ("kind" = 'MATCH' AND "proposal_id" IS NOT NULL AND "friend_key" IS NULL)
      OR ("kind" = 'FRIEND' AND "proposal_id" IS NULL AND "friend_key" IS NOT NULL)
    );
