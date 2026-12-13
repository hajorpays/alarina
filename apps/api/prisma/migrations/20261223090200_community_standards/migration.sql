-- Community standards agreed in setup (no hookups, no paid dating, respect), with the time.
ALTER TABLE "participant_profiles" ADD COLUMN "standards_agreed_at" TIMESTAMPTZ(3);
