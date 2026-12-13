-- ADR 0057: snap-style chat. Stickers and GIFs, edits, saving in the chat, replays, mute,
-- "after viewing" (disappear_seconds = -1, the default for new chats) and streaks.
ALTER TYPE "MessageKind" ADD VALUE 'STICKER';
ALTER TYPE "MessageKind" ADD VALUE 'GIF';

ALTER TABLE "conversations" ADD COLUMN "streak_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "conversations" ADD COLUMN "streak_day" DATE;

ALTER TABLE "conversation_members" ADD COLUMN "muted_until" TIMESTAMPTZ(3);
ALTER TABLE "conversation_members" ADD COLUMN "left_at" TIMESTAMPTZ(3);
ALTER TABLE "conversation_members" ADD COLUMN "last_sent_day" DATE;

ALTER TABLE "messages" ADD COLUMN "edited_at" TIMESTAMPTZ(3);
ALTER TABLE "messages" ADD COLUMN "saved_at" TIMESTAMPTZ(3);

ALTER TABLE "message_opens" ADD COLUMN "replayed_at" TIMESTAMPTZ(3);
