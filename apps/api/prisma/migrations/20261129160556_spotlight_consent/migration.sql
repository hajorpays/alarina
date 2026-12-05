/*
  Warnings:

  - Added the required column `expires_at` to the `spotlights` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "SpotlightStatus" AS ENUM ('PROPOSED', 'SENT', 'DECLINED', 'EXPIRED');

-- AlterTable
ALTER TABLE "spotlights" ADD COLUMN     "expires_at" TIMESTAMPTZ(3) NOT NULL,
ADD COLUMN     "sent_at" TIMESTAMPTZ(3),
ADD COLUMN     "status" "SpotlightStatus" NOT NULL DEFAULT 'PROPOSED',
ALTER COLUMN "sent_count" SET DEFAULT 0;
