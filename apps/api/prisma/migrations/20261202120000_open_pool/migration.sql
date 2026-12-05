-- ADR 0034: singles who choose to be open see each other in Discover, with no circle involved.
ALTER TYPE "InterestSource" ADD VALUE 'OPEN';
ALTER TYPE "ProposalType" ADD VALUE 'OPEN_MATCH';
ALTER TABLE "interests" ALTER COLUMN "circle_id" DROP NOT NULL;
