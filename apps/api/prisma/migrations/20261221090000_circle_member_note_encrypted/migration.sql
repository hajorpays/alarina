-- A join request's note to the coordinator is now encrypted like every other private note.
-- Step 1: the encrypted column. Existing notes are encrypted into it by
-- `pnpm --filter @alarina/api exec tsx src/cli/encrypt-circle-notes.ts` before step 2 drops the plain column.
ALTER TABLE "circle_members" ADD COLUMN "note_encrypted" TEXT;
