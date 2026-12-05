-- CreateEnum
CREATE TYPE "ParticipantStatus" AS ENUM ('ONBOARDING', 'ACTIVE', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "LagosArea" AS ENUM ('IKOYI_VI_ISLAND', 'LEKKI_AJAH', 'IKEJA_MARYLAND', 'YABA_SURULERE', 'GBAGADA_MAGODO_KETU', 'FESTAC_APAPA_AMUWO', 'IKORODU', 'ALIMOSHO_EGBEDA');

-- CreateEnum
CREATE TYPE "IntentionType" AS ENUM ('MARRIAGE_ORIENTED', 'SERIOUS_RELATIONSHIP', 'OPEN_TO_EXPLORING');

-- CreateEnum
CREATE TYPE "MarriageTimeline" AS ENUM ('WITHIN_1_2_YEARS', 'WITHIN_2_4_YEARS', 'NO_FIXED_TIMELINE', 'UNSURE_ABOUT_MARRIAGE');

-- CreateEnum
CREATE TYPE "WantsChildren" AS ENUM ('YES', 'NO', 'UNSURE');

-- CreateEnum
CREATE TYPE "Smoking" AS ENUM ('NEVER', 'SOMETIMES', 'REGULARLY');

-- CreateEnum
CREATE TYPE "Drinking" AS ENUM ('NEVER', 'SOCIALLY', 'REGULARLY');

-- CreateEnum
CREATE TYPE "Relocation" AS ENUM ('OPEN', 'MAYBE', 'NO');

-- CreateEnum
CREATE TYPE "FamilyInvolvement" AS ENUM ('CLOSE', 'SOME', 'INDEPENDENT');

-- CreateEnum
CREATE TYPE "Intercultural" AS ENUM ('YES', 'OPEN_TO_DISCUSS', 'NOT_SURE');

-- CreateEnum
CREATE TYPE "DealBreaker" AS ENUM ('PARTNER_SMOKES', 'PARTNER_DRINKS_REGULARLY', 'PARTNER_HAS_CHILDREN', 'PARTNER_WANTS_CHILDREN', 'PARTNER_DOES_NOT_WANT_CHILDREN');

-- CreateEnum
CREATE TYPE "DisclosureField" AS ENUM ('AGE', 'AREA', 'INTERESTS', 'LIFESTYLE', 'FAITH');

-- CreateEnum
CREATE TYPE "DisclosureLevel" AS ENUM ('PREVIEW', 'AFTER_MUTUAL', 'HIDDEN');

-- CreateEnum
CREATE TYPE "PoolStatus" AS ENUM ('OPTED_IN', 'PAUSED', 'OPTED_OUT');

-- CreateEnum
CREATE TYPE "TrustPermission" AS ENUM ('RECOMMENDER', 'MATCHMAKER', 'TRUSTED_MATCHMAKER');

-- CreateEnum
CREATE TYPE "TrustStatus" AS ENUM ('ACTIVE', 'REVOKED');

-- CreateTable
CREATE TABLE "participant_profiles" (
    "user_id" UUID NOT NULL,
    "status" "ParticipantStatus" NOT NULL DEFAULT 'ONBOARDING',
    "date_of_birth_encrypted" TEXT,
    "area" "LagosArea",
    "gender_encrypted" TEXT,
    "seeking_gender_encrypted" TEXT,
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activated_at" TIMESTAMPTZ(3),
    "withdrawn_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "participant_profiles_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "relationship_intentions" (
    "user_id" UUID NOT NULL,
    "intention" "IntentionType" NOT NULL,
    "open_to_marriage" BOOLEAN NOT NULL DEFAULT false,
    "open_to_serious" BOOLEAN NOT NULL DEFAULT false,
    "marriage_timeline" "MarriageTimeline",
    "available_to_meet" BOOLEAN NOT NULL,
    "confirmed_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "relationship_intentions_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "participant_preferences" (
    "user_id" UUID NOT NULL,
    "age_min" INTEGER,
    "age_max" INTEGER,
    "partner_areas" "LagosArea"[],
    "has_children" BOOLEAN,
    "wants_children" "WantsChildren",
    "smoking" "Smoking",
    "drinking" "Drinking",
    "relocation" "Relocation",
    "family_involvement" "FamilyInvolvement",
    "intercultural" "Intercultural",
    "deal_breakers" "DealBreaker"[],
    "interests" TEXT[],
    "faith_encrypted" TEXT,
    "faith_importance_encrypted" TEXT,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "participant_preferences_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "disclosure_permissions" (
    "user_id" UUID NOT NULL,
    "field" "DisclosureField" NOT NULL,
    "level" "DisclosureLevel" NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "disclosure_permissions_pkey" PRIMARY KEY ("user_id","field")
);

-- CreateTable
CREATE TABLE "matchmaking_pool_settings" (
    "user_id" UUID NOT NULL,
    "status" "PoolStatus" NOT NULL DEFAULT 'OPTED_OUT',
    "paused_until" TIMESTAMPTZ(3),
    "changed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "matchmaking_pool_settings_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "trusted_circle" (
    "id" UUID NOT NULL,
    "participant_id" UUID NOT NULL,
    "matchmaker_id" UUID NOT NULL,
    "permission" "TrustPermission" NOT NULL,
    "status" "TrustStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "trusted_circle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trust_invites" (
    "id" UUID NOT NULL,
    "participant_id" UUID NOT NULL,
    "permission" "TrustPermission" NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "accepted_at" TIMESTAMPTZ(3),
    "accepted_by_id" UUID,
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trust_invites_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "participant_profiles_status_idx" ON "participant_profiles"("status");

-- CreateIndex
CREATE INDEX "matchmaking_pool_settings_status_idx" ON "matchmaking_pool_settings"("status");

-- CreateIndex
CREATE INDEX "trusted_circle_matchmaker_id_status_idx" ON "trusted_circle"("matchmaker_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "trusted_circle_participant_id_matchmaker_id_key" ON "trusted_circle"("participant_id", "matchmaker_id");

-- CreateIndex
CREATE UNIQUE INDEX "trust_invites_token_hash_key" ON "trust_invites"("token_hash");

-- CreateIndex
CREATE INDEX "trust_invites_participant_id_created_at_idx" ON "trust_invites"("participant_id", "created_at");

-- AddForeignKey
ALTER TABLE "participant_profiles" ADD CONSTRAINT "participant_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "relationship_intentions" ADD CONSTRAINT "relationship_intentions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "participant_profiles"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "participant_preferences" ADD CONSTRAINT "participant_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "participant_profiles"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disclosure_permissions" ADD CONSTRAINT "disclosure_permissions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "participant_profiles"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matchmaking_pool_settings" ADD CONSTRAINT "matchmaking_pool_settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "participant_profiles"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trusted_circle" ADD CONSTRAINT "trusted_circle_participant_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trusted_circle" ADD CONSTRAINT "trusted_circle_matchmaker_id_fkey" FOREIGN KEY ("matchmaker_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trust_invites" ADD CONSTRAINT "trust_invites_participant_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trust_invites" ADD CONSTRAINT "trust_invites_accepted_by_id_fkey" FOREIGN KEY ("accepted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Integrity rules the application must never violate (Phase 3).
ALTER TABLE "participant_profiles"
  ADD CONSTRAINT "participant_active_has_activated_at"
    CHECK ("status" <> 'ACTIVE' OR "activated_at" IS NOT NULL),
  ADD CONSTRAINT "participant_withdrawn_has_withdrawn_at"
    CHECK (("status" = 'WITHDRAWN') = ("withdrawn_at" IS NOT NULL));

ALTER TABLE "participant_preferences"
  ADD CONSTRAINT "preferences_age_range_valid"
    CHECK (("age_min" IS NULL OR "age_min" BETWEEN 18 AND 80)
       AND ("age_max" IS NULL OR "age_max" BETWEEN 18 AND 80)
       AND ("age_min" IS NULL OR "age_max" IS NULL OR "age_min" <= "age_max")),
  ADD CONSTRAINT "preferences_faith_pair"
    CHECK (("faith_encrypted" IS NULL) = ("faith_importance_encrypted" IS NULL));

ALTER TABLE "matchmaking_pool_settings"
  ADD CONSTRAINT "pool_paused_until_only_when_paused"
    CHECK ("paused_until" IS NULL OR "status" = 'PAUSED');

ALTER TABLE "trusted_circle"
  ADD CONSTRAINT "trusted_circle_not_self" CHECK ("participant_id" <> "matchmaker_id"),
  ADD CONSTRAINT "trusted_circle_revoked_at"
    CHECK (("status" = 'REVOKED') = ("revoked_at" IS NOT NULL));

ALTER TABLE "trust_invites"
  ADD CONSTRAINT "trust_invite_accepted_pair"
    CHECK (("accepted_at" IS NULL) = ("accepted_by_id" IS NULL)),
  ADD CONSTRAINT "trust_invite_not_self"
    CHECK ("accepted_by_id" IS NULL OR "accepted_by_id" <> "participant_id");
