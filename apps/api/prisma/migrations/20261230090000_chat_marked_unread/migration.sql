-- ADR 0068: "Mark as unread" from the chat list.
ALTER TABLE "conversation_members" ADD COLUMN "marked_unread" BOOLEAN NOT NULL DEFAULT false;
