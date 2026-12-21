-- ADR 0071: bring a friend, both get extra Interested.
ALTER TABLE "users" ADD COLUMN "bonus_interests" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "invite_bonuses" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "friend_id" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "ref" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "invite_bonuses_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "invite_bonuses_ref_key" ON "invite_bonuses"("ref");
CREATE INDEX "invite_bonuses_user_id_created_at_idx" ON "invite_bonuses"("user_id", "created_at");
ALTER TABLE "invite_bonuses" ADD CONSTRAINT "invite_bonuses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
