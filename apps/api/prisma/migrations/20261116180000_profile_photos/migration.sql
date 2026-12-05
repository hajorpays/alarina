-- ADR 0027: members' own photos, encrypted at rest, disclosed only after mutual approval.

-- AlterEnum
ALTER TYPE "DisclosureField" ADD VALUE 'PHOTO';

-- CreateTable
CREATE TABLE "profile_photos" (
    "user_id" UUID NOT NULL,
    "data_encrypted" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "profile_photos_pkey" PRIMARY KEY ("user_id")
);

-- AddForeignKey
ALTER TABLE "profile_photos" ADD CONSTRAINT "profile_photos_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "participant_profiles"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;
