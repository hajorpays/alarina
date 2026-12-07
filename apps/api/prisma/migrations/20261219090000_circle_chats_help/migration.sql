-- CreateEnum
CREATE TYPE "HelpTopic" AS ENUM ('ACCOUNT', 'SAFETY', 'CIRCLES', 'MATCHES_CHATS', 'VERIFICATION', 'PRIVACY', 'BUG', 'IDEA', 'OTHER');

-- CreateEnum
CREATE TYPE "HelpVia" AS ENUM ('HELP_CENTER', 'COMPANION');

-- CreateEnum
CREATE TYPE "HelpStatus" AS ENUM ('OPEN', 'ANSWERED', 'CLOSED');

-- AlterEnum
ALTER TYPE "ConversationKind" ADD VALUE 'CIRCLE';

-- AlterTable
ALTER TABLE "conversations" ADD COLUMN     "circle_id" UUID,
ADD COLUMN     "circle_key" TEXT;

-- CreateTable
CREATE TABLE "help_requests" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "topic" "HelpTopic" NOT NULL,
    "via" "HelpVia" NOT NULL DEFAULT 'HELP_CENTER',
    "status" "HelpStatus" NOT NULL DEFAULT 'OPEN',
    "member_read_at" TIMESTAMPTZ(3),
    "last_message_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "help_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "help_messages" (
    "id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "from_staff" BOOLEAN NOT NULL DEFAULT false,
    "staff_id" UUID,
    "body_encrypted" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "help_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "help_requests_status_last_message_at_idx" ON "help_requests"("status", "last_message_at");

-- CreateIndex
CREATE INDEX "help_requests_user_id_last_message_at_idx" ON "help_requests"("user_id", "last_message_at");

-- CreateIndex
CREATE INDEX "help_requests_closed_at_idx" ON "help_requests"("closed_at");

-- CreateIndex
CREATE INDEX "help_messages_request_id_created_at_idx" ON "help_messages"("request_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "conversations_circle_key_key" ON "conversations"("circle_key");

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_circle_id_fkey" FOREIGN KEY ("circle_id") REFERENCES "circles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "help_requests" ADD CONSTRAINT "help_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "help_messages" ADD CONSTRAINT "help_messages_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "help_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

