-- ADR 0066: bring a friend, both get a few days of Plus.
ALTER TYPE "PlusSource" ADD VALUE IF NOT EXISTS 'REFERRAL';
