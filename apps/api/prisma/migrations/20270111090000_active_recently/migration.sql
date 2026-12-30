-- ADR 0081: "Active recently" in Discover, two-way, on by default.
ALTER TABLE "users" ADD COLUMN "show_activity" BOOLEAN NOT NULL DEFAULT true;
-- Finding each person's latest session quickly.
CREATE INDEX "sessions_user_id_last_seen_at_idx" ON "sessions"("user_id", "last_seen_at");
