-- ADR 0043: a matchmaker's check-in group chat on a past match.
ALTER TYPE "ConversationKind" ADD VALUE 'CHECK_IN';
ALTER TYPE "ConversationCloseReason" ADD VALUE 'NO_REPLY';
ALTER TYPE "ConversationCloseReason" ADD VALUE 'LEFT';
ALTER TYPE "NotificationKind" ADD VALUE 'CHECK_IN_REQUEST';

ALTER TABLE "conversations" ADD COLUMN "check_in_proposal_id" UUID, ADD COLUMN "expires_at" TIMESTAMPTZ(3);
CREATE INDEX "conversations_check_in_proposal_id_idx" ON "conversations"("check_in_proposal_id");
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_check_in_proposal_id_fkey" FOREIGN KEY ("check_in_proposal_id") REFERENCES "introduction_proposals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TYPE "CheckInInviteStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED');
CREATE TABLE "check_in_invites" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "CheckInInviteStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answered_at" TIMESTAMPTZ(3),
    CONSTRAINT "check_in_invites_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "check_in_invites_conversation_id_user_id_key" ON "check_in_invites"("conversation_id", "user_id");
CREATE INDEX "check_in_invites_user_id_status_idx" ON "check_in_invites"("user_id", "status");
ALTER TABLE "check_in_invites" ADD CONSTRAINT "check_in_invites_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "check_in_invites" ADD CONSTRAINT "check_in_invites_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
