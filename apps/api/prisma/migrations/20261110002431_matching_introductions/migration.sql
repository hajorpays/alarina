-- CreateEnum
CREATE TYPE "ProposalType" AS ENUM ('DIRECT_INTRODUCTION', 'NETWORK_REFERRAL', 'MULTI_PARTY_INTRODUCTION', 'PLATFORM_DISCOVERED', 'PARTICIPANT_REQUESTED');

-- CreateEnum
CREATE TYPE "ProposalStatus" AS ENUM ('QUEUED', 'AWAITING_RESPONSES', 'CONFIRMED', 'DECLINED', 'EXPIRED', 'CANCELLED', 'BLOCKED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "PartyResponse" AS ENUM ('PENDING', 'APPROVED', 'DECLINED');

-- CreateEnum
CREATE TYPE "FacilitatorRole" AS ENUM ('INITIATOR', 'REFERRING_MATCHMAKER', 'FACILITATOR');

-- CreateEnum
CREATE TYPE "DisclosureStage" AS ENUM ('PREVIEW', 'MUTUAL');

-- CreateEnum
CREATE TYPE "ReferralKind" AS ENUM ('MATCHMAKER_REFERRAL', 'PARTICIPANT_REQUEST');

-- CreateEnum
CREATE TYPE "ReferralStatus" AS ENUM ('PENDING', 'EXPLORING', 'SUGGESTED', 'DECLINED', 'REVOKED', 'EXPIRED');

-- CreateTable
CREATE TABLE "match_candidates" (
    "id" UUID NOT NULL,
    "user_a_id" UUID NOT NULL,
    "user_b_id" UUID NOT NULL,
    "engine_version" VARCHAR(40) NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "dimensions" JSONB NOT NULL,
    "reasons" JSONB NOT NULL,
    "eligibility" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "match_candidates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "introduction_proposals" (
    "id" UUID NOT NULL,
    "type" "ProposalType" NOT NULL,
    "status" "ProposalStatus" NOT NULL DEFAULT 'QUEUED',
    "pair_key" VARCHAR(80),
    "candidate_id" UUID,
    "engine_version" VARCHAR(40),
    "reasons" JSONB,
    "note_encrypted" TEXT,
    "initiator_named" BOOLEAN NOT NULL DEFAULT false,
    "referral_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "activated_at" TIMESTAMPTZ(3),
    "confirmed_at" TIMESTAMPTZ(3),
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "introduction_proposals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "introduction_parties" (
    "id" UUID NOT NULL,
    "proposal_id" UUID NOT NULL,
    "user_id" UUID,
    "nomination_id" UUID,
    "added_by_id" UUID,
    "response" "PartyResponse" NOT NULL DEFAULT 'PENDING',
    "responded_at" TIMESTAMPTZ(3),

    CONSTRAINT "introduction_parties_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "introduction_facilitators" (
    "id" UUID NOT NULL,
    "proposal_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "FacilitatorRole" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "introduction_facilitators_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "disclosure_events" (
    "id" BIGSERIAL NOT NULL,
    "proposal_id" UUID NOT NULL,
    "viewer_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,
    "stage" "DisclosureStage" NOT NULL,
    "fields" TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "disclosure_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "network_referrals" (
    "id" UUID NOT NULL,
    "kind" "ReferralKind" NOT NULL,
    "referrer_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,
    "recipient_id" UUID,
    "parent_id" UUID,
    "token_hash" TEXT,
    "note_encrypted" TEXT,
    "status" "ReferralStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "responded_at" TIMESTAMPTZ(3),
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "network_referrals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blocks" (
    "id" UUID NOT NULL,
    "blocker_id" UUID NOT NULL,
    "blocked_id" UUID NOT NULL,
    "proposal_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "blocks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "match_candidates_user_a_id_idx" ON "match_candidates"("user_a_id");

-- CreateIndex
CREATE INDEX "match_candidates_user_b_id_idx" ON "match_candidates"("user_b_id");

-- CreateIndex
CREATE UNIQUE INDEX "introduction_proposals_candidate_id_key" ON "introduction_proposals"("candidate_id");

-- CreateIndex
CREATE UNIQUE INDEX "introduction_proposals_referral_id_key" ON "introduction_proposals"("referral_id");

-- CreateIndex
CREATE INDEX "introduction_proposals_status_expires_at_idx" ON "introduction_proposals"("status", "expires_at");

-- CreateIndex
CREATE INDEX "introduction_proposals_pair_key_idx" ON "introduction_proposals"("pair_key");

-- CreateIndex
CREATE INDEX "introduction_parties_user_id_response_idx" ON "introduction_parties"("user_id", "response");

-- CreateIndex
CREATE UNIQUE INDEX "introduction_parties_proposal_id_user_id_key" ON "introduction_parties"("proposal_id", "user_id");

-- CreateIndex
CREATE INDEX "introduction_facilitators_user_id_idx" ON "introduction_facilitators"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "introduction_facilitators_proposal_id_user_id_key" ON "introduction_facilitators"("proposal_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "disclosure_events_proposal_id_viewer_id_stage_key" ON "disclosure_events"("proposal_id", "viewer_id", "stage");

-- CreateIndex
CREATE UNIQUE INDEX "network_referrals_token_hash_key" ON "network_referrals"("token_hash");

-- CreateIndex
CREATE INDEX "network_referrals_referrer_id_created_at_idx" ON "network_referrals"("referrer_id", "created_at");

-- CreateIndex
CREATE INDEX "network_referrals_recipient_id_status_idx" ON "network_referrals"("recipient_id", "status");

-- CreateIndex
CREATE INDEX "network_referrals_subject_id_idx" ON "network_referrals"("subject_id");

-- CreateIndex
CREATE INDEX "blocks_blocked_id_idx" ON "blocks"("blocked_id");

-- CreateIndex
CREATE UNIQUE INDEX "blocks_blocker_id_blocked_id_key" ON "blocks"("blocker_id", "blocked_id");

-- AddForeignKey
ALTER TABLE "match_candidates" ADD CONSTRAINT "match_candidates_user_a_id_fkey" FOREIGN KEY ("user_a_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_candidates" ADD CONSTRAINT "match_candidates_user_b_id_fkey" FOREIGN KEY ("user_b_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "introduction_proposals" ADD CONSTRAINT "introduction_proposals_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "match_candidates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "introduction_proposals" ADD CONSTRAINT "introduction_proposals_referral_id_fkey" FOREIGN KEY ("referral_id") REFERENCES "network_referrals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "introduction_parties" ADD CONSTRAINT "introduction_parties_proposal_id_fkey" FOREIGN KEY ("proposal_id") REFERENCES "introduction_proposals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "introduction_parties" ADD CONSTRAINT "introduction_parties_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "introduction_parties" ADD CONSTRAINT "introduction_parties_nomination_id_fkey" FOREIGN KEY ("nomination_id") REFERENCES "nominations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "introduction_facilitators" ADD CONSTRAINT "introduction_facilitators_proposal_id_fkey" FOREIGN KEY ("proposal_id") REFERENCES "introduction_proposals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "introduction_facilitators" ADD CONSTRAINT "introduction_facilitators_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disclosure_events" ADD CONSTRAINT "disclosure_events_proposal_id_fkey" FOREIGN KEY ("proposal_id") REFERENCES "introduction_proposals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "network_referrals" ADD CONSTRAINT "network_referrals_referrer_id_fkey" FOREIGN KEY ("referrer_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "network_referrals" ADD CONSTRAINT "network_referrals_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "network_referrals" ADD CONSTRAINT "network_referrals_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "network_referrals" ADD CONSTRAINT "network_referrals_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "network_referrals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blocks" ADD CONSTRAINT "blocks_blocker_id_fkey" FOREIGN KEY ("blocker_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blocks" ADD CONSTRAINT "blocks_blocked_id_fkey" FOREIGN KEY ("blocked_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── Hand-written integrity rules (ADR 0015) ────────────────────────────────
ALTER TABLE "match_candidates"
  ADD CONSTRAINT "match_candidates_ordered_pair" CHECK ("user_a_id" < "user_b_id"),
  ADD CONSTRAINT "match_candidates_score_range" CHECK ("score" >= 0 AND "score" <= 1);

ALTER TABLE "introduction_proposals"
  ADD CONSTRAINT "proposals_closed_when_terminal"
    CHECK (("status" IN ('QUEUED', 'AWAITING_RESPONSES', 'CONFIRMED')) = ("closed_at" IS NULL)),
  ADD CONSTRAINT "proposals_confirmed_at"
    CHECK ("status" <> 'CONFIRMED' OR "confirmed_at" IS NOT NULL),
  ADD CONSTRAINT "proposals_active_has_pair"
    CHECK ("status" = 'QUEUED' OR "closed_at" IS NOT NULL OR ("pair_key" IS NOT NULL AND "activated_at" IS NOT NULL)),
  ADD CONSTRAINT "proposals_platform_has_candidate"
    CHECK ("type" <> 'PLATFORM_DISCOVERED' OR "candidate_id" IS NOT NULL OR "closed_at" IS NOT NULL);

ALTER TABLE "introduction_parties"
  ADD CONSTRAINT "parties_identified" CHECK ("user_id" IS NOT NULL OR "nomination_id" IS NOT NULL),
  ADD CONSTRAINT "parties_responded_at"
    CHECK (("response" = 'PENDING') = ("responded_at" IS NULL));

ALTER TABLE "network_referrals"
  ADD CONSTRAINT "referrals_not_self_subject" CHECK ("recipient_id" IS NULL OR "recipient_id" <> "subject_id"),
  ADD CONSTRAINT "referrals_not_self_recipient" CHECK ("recipient_id" IS NULL OR "recipient_id" <> "referrer_id"),
  ADD CONSTRAINT "referrals_recipient_once_opened"
    CHECK ("status" IN ('PENDING', 'REVOKED', 'EXPIRED') OR "recipient_id" IS NOT NULL),
  ADD CONSTRAINT "referrals_closed_when_terminal"
    CHECK (("status" IN ('PENDING', 'EXPLORING')) = ("closed_at" IS NULL));

ALTER TABLE "blocks" ADD CONSTRAINT "blocks_not_self" CHECK ("blocker_id" <> "blocked_id");
