-- Sister circles (ADR 0061): two friends' circles linked for a week.
CREATE TYPE "SisterCircleStatus" AS ENUM ('PROPOSED', 'ACTIVE', 'DECLINED', 'WITHDRAWN', 'ENDED');

ALTER TABLE "circle_members" ADD COLUMN "sister_opt_out" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "sister_circles" (
    "id" UUID NOT NULL,
    "from_circle_id" UUID NOT NULL,
    "to_circle_id" UUID NOT NULL,
    "status" "SisterCircleStatus" NOT NULL DEFAULT 'PROPOSED',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "started_at" TIMESTAMPTZ(3),
    "ended_at" TIMESTAMPTZ(3),
    CONSTRAINT "sister_circles_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "sister_circles_from_circle_id_status_idx" ON "sister_circles"("from_circle_id", "status");
CREATE INDEX "sister_circles_to_circle_id_status_idx" ON "sister_circles"("to_circle_id", "status");

ALTER TABLE "sister_circles" ADD CONSTRAINT "sister_circles_from_circle_id_fkey" FOREIGN KEY ("from_circle_id") REFERENCES "circles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "sister_circles" ADD CONSTRAINT "sister_circles_to_circle_id_fkey" FOREIGN KEY ("to_circle_id") REFERENCES "circles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
