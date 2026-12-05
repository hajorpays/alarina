-- AlterTable
ALTER TABLE "circle_members" ADD COLUMN     "pass_ask_open" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "pass_asked_at" TIMESTAMPTZ(3);
