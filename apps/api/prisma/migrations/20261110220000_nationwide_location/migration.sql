-- ADR 0021: location goes nationwide. A state (36 + FCT) plus an optional broad city/area.
-- The old LagosArea values are kept verbatim as city keys, so no stored value is lost.

-- CreateEnum
CREATE TYPE "NigerianState" AS ENUM ('ABIA', 'ADAMAWA', 'AKWA_IBOM', 'ANAMBRA', 'BAUCHI', 'BAYELSA', 'BENUE', 'BORNO', 'CROSS_RIVER', 'DELTA', 'EBONYI', 'EDO', 'EKITI', 'ENUGU', 'FCT', 'GOMBE', 'IMO', 'JIGAWA', 'KADUNA', 'KANO', 'KATSINA', 'KEBBI', 'KOGI', 'KWARA', 'LAGOS', 'NASARAWA', 'NIGER', 'OGUN', 'ONDO', 'OSUN', 'OYO', 'PLATEAU', 'RIVERS', 'SOKOTO', 'TARABA', 'YOBE', 'ZAMFARA');

-- Profiles: add the state, widen area from the Lagos-only enum to a validated text key.
ALTER TABLE "participant_profiles" ADD COLUMN "state" "NigerianState";
ALTER TABLE "participant_profiles" ALTER COLUMN "area" TYPE TEXT USING "area"::text;
-- Every existing area was a Lagos area.
UPDATE "participant_profiles" SET "state" = 'LAGOS' WHERE "area" IS NOT NULL;

-- Preferences: add preferred states; partner areas become text keys.
ALTER TABLE "participant_preferences" ADD COLUMN "partner_states" "NigerianState"[];
ALTER TABLE "participant_preferences" ALTER COLUMN "partner_areas" TYPE TEXT[] USING "partner_areas"::text[];
-- Existing participants joined when introductions were Lagos-only. Keep them in Lagos until they
-- choose to widen it themselves; never silently expand who they can be introduced to.
UPDATE "participant_preferences" SET "partner_states" = ARRAY['LAGOS']::"NigerianState"[];

-- DropEnum
DROP TYPE "LagosArea";
