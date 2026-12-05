-- ADR 0033: a coordinator can run several circles.
DROP INDEX "circles_owner_id_key";
CREATE INDEX "circles_owner_id_idx" ON "circles"("owner_id");
