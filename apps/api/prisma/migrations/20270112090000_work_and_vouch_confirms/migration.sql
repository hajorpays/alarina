-- ADR 0084: what someone does, and what a vouch says.
CREATE TYPE "WorkStatus" AS ENUM ('EMPLOYED', 'BUSINESS_OWNER', 'SELF_EMPLOYED', 'STUDENT', 'BETWEEN_JOBS');
CREATE TYPE "VouchConfirm" AS ENUM ('SINGLE', 'SERIOUS', 'KNOWS_WORK', 'WOULD_INTRODUCE');

ALTER TABLE "participant_profiles" ADD COLUMN "work_status" "WorkStatus", ADD COLUMN "work_title" VARCHAR(60);
ALTER TABLE "recommendations" ADD COLUMN "confirms" "VouchConfirm"[] DEFAULT ARRAY[]::"VouchConfirm"[];
ALTER TABLE "circle_members" ADD COLUMN "confirms" "VouchConfirm"[] DEFAULT ARRAY[]::"VouchConfirm"[];
