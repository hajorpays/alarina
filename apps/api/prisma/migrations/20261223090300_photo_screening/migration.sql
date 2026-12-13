-- ADR 0058: photos our own on-server check flags as sexual arrive blurred; repeat senders raise a
-- flag for the safety team (never the photos themselves).
ALTER TABLE "message_media" ADD COLUMN "sensitive" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "safety_flags" (
    "id" UUID NOT NULL,
    "subject_user_id" UUID NOT NULL,
    "kind" VARCHAR(40) NOT NULL,
    "count" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(3),
    CONSTRAINT "safety_flags_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "safety_flags_resolved_at_created_at_idx" ON "safety_flags"("resolved_at", "created_at");
CREATE INDEX "safety_flags_subject_user_id_kind_created_at_idx" ON "safety_flags"("subject_user_id", "kind", "created_at");
ALTER TABLE "safety_flags" ADD CONSTRAINT "safety_flags_subject_user_id_fkey" FOREIGN KEY ("subject_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
