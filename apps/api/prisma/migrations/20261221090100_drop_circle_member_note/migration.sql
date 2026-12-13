-- Step 2: drop the plain-text note, once every note has been encrypted into note_encrypted
-- (src/cli/encrypt-circle-notes.ts). Refuses to run while any note is still only in plain text,
-- so no one's words are lost.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "circle_members" WHERE "note" IS NOT NULL AND "note_encrypted" IS NULL) THEN
    RAISE EXCEPTION 'circle_members.note still holds plain-text notes: run src/cli/encrypt-circle-notes.ts first';
  END IF;
END $$;

ALTER TABLE "circle_members" DROP COLUMN "note";
