-- ADR 0038: genotype as a hidden, separately consented matching rule.
ALTER TYPE "ConsentType" ADD VALUE 'SENSITIVE_DATA_GENOTYPE';
ALTER TABLE "participant_preferences" ADD COLUMN "genotype_encrypted" TEXT;
