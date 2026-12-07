-- ADR 0049: a coordinator offers a friend outside the circle a pass for 1, 3 or 7 days.
CREATE TYPE "PassOfferStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'WITHDRAWN');

CREATE TABLE "circle_pass_offers" (
  "id" UUID NOT NULL,
  "circle_id" UUID NOT NULL,
  "friend_id" UUID NOT NULL,
  "days" SMALLINT NOT NULL,
  "status" "PassOfferStatus" NOT NULL DEFAULT 'PENDING',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "responded_at" TIMESTAMPTZ(3),
  "pass_id" UUID,
  CONSTRAINT "circle_pass_offers_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "circle_pass_offers_pass_id_key" ON "circle_pass_offers"("pass_id");
CREATE INDEX "circle_pass_offers_friend_id_status_idx" ON "circle_pass_offers"("friend_id", "status");
CREATE INDEX "circle_pass_offers_circle_id_status_idx" ON "circle_pass_offers"("circle_id", "status");
ALTER TABLE "circle_pass_offers" ADD CONSTRAINT "circle_pass_offers_circle_id_fkey" FOREIGN KEY ("circle_id") REFERENCES "circles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "circle_pass_offers" ADD CONSTRAINT "circle_pass_offers_friend_id_fkey" FOREIGN KEY ("friend_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "circle_passes" ADD COLUMN "from_offer" BOOLEAN NOT NULL DEFAULT false;
