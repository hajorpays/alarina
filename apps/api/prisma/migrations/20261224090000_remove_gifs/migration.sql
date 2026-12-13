-- GIFs removed for now (product owner, 2026-12-10; the Tenor API has shut down). Postgres can't
-- drop one enum value, so the type is rebuilt without it. Any GIF messages (development only)
-- go first, with their stored clips and report copies.
DELETE FROM "report_media" WHERE "kind" = 'GIF';
DELETE FROM "messages" WHERE "kind" = 'GIF';

ALTER TYPE "MessageKind" RENAME TO "MessageKind_old";
CREATE TYPE "MessageKind" AS ENUM ('TEXT', 'PHOTO', 'VIDEO', 'VOICE', 'SCREENSHOT', 'TIMER', 'STICKER');
ALTER TABLE "messages" ALTER COLUMN "kind" DROP DEFAULT;
ALTER TABLE "messages" ALTER COLUMN "kind" TYPE "MessageKind" USING ("kind"::text::"MessageKind");
ALTER TABLE "messages" ALTER COLUMN "kind" SET DEFAULT 'TEXT';
ALTER TABLE "report_media" ALTER COLUMN "kind" TYPE "MessageKind" USING ("kind"::text::"MessageKind");
DROP TYPE "MessageKind_old";
