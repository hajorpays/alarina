-- CreateEnum
CREATE TYPE "CircleJoinRelation" AS ENUM ('FRIEND', 'MUTUAL_FRIEND', 'NOT_MET');

-- AlterTable
ALTER TABLE "circle_members" ADD COLUMN     "mutual_friend" VARCHAR(40),
ADD COLUMN     "relation" "CircleJoinRelation";
