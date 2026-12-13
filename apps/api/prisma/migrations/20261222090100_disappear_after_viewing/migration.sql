-- ADR 0057: -1 means "after viewing" (deleted once everyone has seen it and left the chat).
ALTER TABLE "conversations" DROP CONSTRAINT "conversations_disappear_positive";
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_disappear_valid" CHECK ("disappear_seconds" IS NULL OR "disappear_seconds" = -1 OR "disappear_seconds" > 0);
