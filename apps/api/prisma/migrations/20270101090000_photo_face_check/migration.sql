-- ADR 0074: whether a profile photo shows one clear face (our own face check at upload).
-- Null for photos added before the check, or when it couldn't run.
ALTER TABLE "profile_photos" ADD COLUMN "face" BOOLEAN;
