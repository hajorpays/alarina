-- ADR 0033: a coordinator's "Not now" on a join request is never shown.
ALTER TABLE "circle_members" ADD COLUMN "quiet_decline" BOOLEAN NOT NULL DEFAULT false;
