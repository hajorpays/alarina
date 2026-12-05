-- AlterTable
ALTER TABLE "circles" ALTER COLUMN "name" DROP NOT NULL;


-- Circles still on their automatic name follow the coordinator's name from now on (ADR 0032).
UPDATE "circles" c SET "name" = NULL
FROM "users" u
WHERE u."id" = c."owner_id" AND c."name" = u."preferred_name" || '''s circle';
