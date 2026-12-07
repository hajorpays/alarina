-- ADR 0048: only singles take part in matchmaking; anyone else is a recommender.
CREATE TYPE "RelationshipStatus" AS ENUM ('SINGLE', 'IN_RELATIONSHIP', 'ENGAGED', 'MARRIED');

ALTER TABLE "users"
  ADD COLUMN "relationship_status" "RelationshipStatus",
  ADD COLUMN "relationship_status_at" TIMESTAMPTZ(3);
