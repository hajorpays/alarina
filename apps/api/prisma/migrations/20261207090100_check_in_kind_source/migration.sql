-- ADR 0043: a check-in is about a past match (separate migration: a new enum value can't be used
-- in the transaction that adds it).
ALTER TABLE "conversations" DROP CONSTRAINT "conversations_kind_source";
ALTER TABLE "conversations"
  ADD CONSTRAINT "conversations_kind_source"
    CHECK (
      ("kind" = 'MATCH' AND "proposal_id" IS NOT NULL AND "friend_key" IS NULL AND "check_in_proposal_id" IS NULL)
      OR ("kind" = 'FRIEND' AND "proposal_id" IS NULL AND "friend_key" IS NOT NULL AND "check_in_proposal_id" IS NULL)
      OR ("kind" = 'CHECK_IN' AND "proposal_id" IS NULL AND "friend_key" IS NULL AND "check_in_proposal_id" IS NOT NULL)
    );
