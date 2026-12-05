-- Matchmakers may choose not to be named to the person they nominate or recommend
-- (product owner, 2026-11-17). Existing rows keep today's behaviour: named.
ALTER TABLE "nominations" ADD COLUMN "hide_nominator" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "recommendations" ADD COLUMN "hide_recommender" BOOLEAN NOT NULL DEFAULT false;
