-- WhatsApp-style chat (ADR 0067), replacing ADR 0057's Snapchat behaviours.

-- "After viewing" is gone: chats on it now keep their messages (disappearing off). Messages already
-- due to go (expires_at set) still go at their time.
UPDATE "conversations" SET "disappear_seconds" = NULL WHERE "disappear_seconds" = -1;
ALTER TABLE "conversations" DROP CONSTRAINT IF EXISTS "conversations_disappear_valid";
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_disappear_valid" CHECK ("disappear_seconds" IS NULL OR "disappear_seconds" > 0);

-- Streaks, save in chat, leaving the chat screen and replays are gone.
ALTER TABLE "conversations" DROP COLUMN "streak_count", DROP COLUMN "streak_day";
ALTER TABLE "conversation_members" DROP COLUMN "left_at", DROP COLUMN "last_sent_day";
ALTER TABLE "messages" DROP COLUMN "saved_at";
ALTER TABLE "message_opens" DROP COLUMN "replayed_at";

-- Screenshot notices are gone, with any already posted. Postgres can't drop one enum value, so
-- the type is rebuilt without it (as in remove_gifs).
DELETE FROM "report_media" WHERE "kind" = 'SCREENSHOT';
DELETE FROM "messages" WHERE "kind" = 'SCREENSHOT';

ALTER TYPE "MessageKind" RENAME TO "MessageKind_old";
CREATE TYPE "MessageKind" AS ENUM ('TEXT', 'PHOTO', 'VIDEO', 'VOICE', 'TIMER', 'STICKER');
ALTER TABLE "messages" ALTER COLUMN "kind" DROP DEFAULT;
ALTER TABLE "messages" ALTER COLUMN "kind" TYPE "MessageKind" USING ("kind"::text::"MessageKind");
ALTER TABLE "messages" ALTER COLUMN "kind" SET DEFAULT 'TEXT';
ALTER TABLE "report_media" ALTER COLUMN "kind" TYPE "MessageKind" USING ("kind"::text::"MessageKind");
DROP TYPE "MessageKind_old";
