-- ADR 0044: an ask to a circle's coordinator is specific (a match, a pass, or an invitation).
CREATE TYPE "ReferralAsk" AS ENUM ('MATCH', 'PASS', 'JOIN');
ALTER TABLE "network_referrals" ADD COLUMN "ask" "ReferralAsk" NOT NULL DEFAULT 'MATCH', ADD COLUMN "circle_id" UUID;
ALTER TABLE "network_referrals" ADD CONSTRAINT "network_referrals_circle_id_fkey" FOREIGN KEY ("circle_id") REFERENCES "circles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
