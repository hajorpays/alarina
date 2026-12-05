-- AlterTable
ALTER TABLE "profile_photos" ADD COLUMN     "discover" BOOLEAN NOT NULL DEFAULT false;


-- Existing profiles: photos 1-3 show in Discover.
UPDATE "profile_photos" SET "discover" = true WHERE "position" BETWEEN 1 AND 2;
