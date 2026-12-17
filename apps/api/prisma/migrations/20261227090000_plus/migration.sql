-- CreateEnum
CREATE TYPE "PlusSource" AS ENUM ('TRIAL', 'FOUNDING', 'APP_STORE', 'PLAY_STORE', 'PAYSTACK', 'STAFF', 'MOCK');

-- CreateEnum
CREATE TYPE "EntitlementStatus" AS ENUM ('ACTIVE', 'CANCELLED', 'REVOKED');

-- AlterTable
ALTER TABLE "interests" ADD COLUMN     "second_look_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "entitlements" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "source" "PlusSource" NOT NULL,
    "status" "EntitlementStatus" NOT NULL DEFAULT 'ACTIVE',
    "plan" VARCHAR(80),
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "external_ref" VARCHAR(200) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "entitlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plus_settings" (
    "user_id" UUID NOT NULL,
    "private_mode" BOOLEAN NOT NULL DEFAULT false,
    "only_verified_id" BOOLEAN NOT NULL DEFAULT false,
    "only_recommended_twice" BOOLEAN NOT NULL DEFAULT false,
    "only_vouched_in_my_circles" BOOLEAN NOT NULL DEFAULT false,
    "travel_state" "NigerianState",
    "travel_city" VARCHAR(60),
    "travel_from_abroad" BOOLEAN NOT NULL DEFAULT false,
    "travel_until" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "plus_settings_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "daily_best_fits" (
    "user_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "subject_id" UUID,
    "reasons" TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_best_fits_pkey" PRIMARY KEY ("user_id","day")
);

-- CreateTable
CREATE TABLE "card_view_days" (
    "user_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "views" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "card_view_days_pkey" PRIMARY KEY ("user_id","day")
);

-- CreateIndex
CREATE UNIQUE INDEX "entitlements_external_ref_key" ON "entitlements"("external_ref");

-- CreateIndex
CREATE INDEX "entitlements_user_id_ends_at_idx" ON "entitlements"("user_id", "ends_at");

-- AddForeignKey
ALTER TABLE "entitlements" ADD CONSTRAINT "entitlements_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plus_settings" ADD CONSTRAINT "plus_settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_best_fits" ADD CONSTRAINT "daily_best_fits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_best_fits" ADD CONSTRAINT "daily_best_fits_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_view_days" ADD CONSTRAINT "card_view_days_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

