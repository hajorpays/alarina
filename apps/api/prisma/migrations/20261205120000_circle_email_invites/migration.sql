-- ADR 0037: a coordinator can invite a friend into their circle by email.
ALTER TABLE "nominations" ADD COLUMN "circle_id" UUID;
ALTER TABLE "nominations" ADD CONSTRAINT "nominations_circle_id_fkey" FOREIGN KEY ("circle_id") REFERENCES "circles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "nominations_circle_id_idx" ON "nominations"("circle_id");
