-- Photos by agreement: in match and circle chats, photos and videos unlock once both people have
-- said yes. Friend chats are unchanged.
ALTER TABLE "conversation_members" ADD COLUMN "photos_ok" BOOLEAN NOT NULL DEFAULT false;
