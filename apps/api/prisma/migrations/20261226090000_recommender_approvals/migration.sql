-- ADR 0064: the team approves recommenders; only approved recommenders vouch for people.
CREATE TYPE "RecommenderStatus" AS ENUM ('PENDING', 'APPROVED', 'DECLINED', 'PAUSED');

CREATE TABLE "recommender_approvals" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "RecommenderStatus" NOT NULL DEFAULT 'PENDING',
    "about_encrypted" TEXT,
    "heard_from_encrypted" TEXT,
    "applied_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ(3),
    "decided_by_id" UUID,
    "reason_code" VARCHAR(40),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "recommender_approvals_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "recommender_approvals_user_id_key" ON "recommender_approvals"("user_id");
CREATE INDEX "recommender_approvals_status_applied_at_idx" ON "recommender_approvals"("status", "applied_at");

ALTER TABLE "recommender_approvals" ADD CONSTRAINT "recommender_approvals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "recommender_approvals" ADD CONSTRAINT "recommender_approvals_decided_by_id_fkey" FOREIGN KEY ("decided_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- People already running a circle or with a recommendation they wrote keep doing so: they were
-- trusted under the earlier rules. The team can pause any of them from the dashboard.
INSERT INTO "recommender_approvals" ("id", "user_id", "status", "applied_at", "decided_at", "reason_code", "updated_at")
SELECT gen_random_uuid(), u."id", 'APPROVED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'EXISTING_COORDINATOR', CURRENT_TIMESTAMP
FROM "users" u
WHERE u."status" <> 'DELETED'
  AND (EXISTS (SELECT 1 FROM "circles" c WHERE c."owner_id" = u."id")
       OR EXISTS (SELECT 1 FROM "recommendations" r WHERE r."recommender_id" = u."id" AND r."status" = 'ACCEPTED' AND r."guest_manage_token_hash" IS NULL));
