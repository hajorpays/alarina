-- ADR 0072: the optional Love profile (a few playful answers, yours only).
ALTER TABLE "users" ADD COLUMN "love_profile" JSONB;
