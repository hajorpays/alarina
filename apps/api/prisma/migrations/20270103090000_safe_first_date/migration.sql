-- CreateEnum
CREATE TYPE "DatePlanStatus" AS ENUM ('PROPOSED', 'CONFIRMED', 'REPLACED', 'CANCELLED', 'ENDED');

-- AlterEnum
ALTER TYPE "MessageKind" ADD VALUE 'DATE_PLAN';

-- CreateTable
CREATE TABLE "date_plans" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "proposer_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "place_encrypted" TEXT NOT NULL,
    "status" "DatePlanStatus" NOT NULL DEFAULT 'PROPOSED',
    "confirmed_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "ended_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "date_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "date_plan_shares" (
    "id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "friend_id" UUID NOT NULL,
    "ask_at" TIMESTAMPTZ(3) NOT NULL,
    "asked_at" TIMESTAMPTZ(3),
    "second_ask_at" TIMESTAMPTZ(3),
    "friend_alerted_at" TIMESTAMPTZ(3),
    "safe_at" TIMESTAMPTZ(3),
    "extensions" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "date_plan_shares_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "date_plans_conversation_id_status_idx" ON "date_plans"("conversation_id", "status");

-- CreateIndex
CREATE INDEX "date_plans_status_starts_at_idx" ON "date_plans"("status", "starts_at");

-- CreateIndex
CREATE INDEX "date_plan_shares_friend_id_idx" ON "date_plan_shares"("friend_id");

-- CreateIndex
CREATE INDEX "date_plan_shares_safe_at_ask_at_idx" ON "date_plan_shares"("safe_at", "ask_at");

-- CreateIndex
CREATE UNIQUE INDEX "date_plan_shares_plan_id_user_id_key" ON "date_plan_shares"("plan_id", "user_id");

-- AddForeignKey
ALTER TABLE "date_plans" ADD CONSTRAINT "date_plans_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "date_plans" ADD CONSTRAINT "date_plans_proposer_id_fkey" FOREIGN KEY ("proposer_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "date_plan_shares" ADD CONSTRAINT "date_plan_shares_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "date_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "date_plan_shares" ADD CONSTRAINT "date_plan_shares_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "date_plan_shares" ADD CONSTRAINT "date_plan_shares_friend_id_fkey" FOREIGN KEY ("friend_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

