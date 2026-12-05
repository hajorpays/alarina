-- Guest recommendations (ADR 0030)
ALTER TYPE "ConsentSource" ADD VALUE 'GUEST_RECOMMENDATION';

ALTER TABLE "recommendations" ADD COLUMN "guest_manage_token_hash" TEXT;
CREATE UNIQUE INDEX "recommendations_guest_manage_token_hash_key" ON "recommendations"("guest_manage_token_hash");
