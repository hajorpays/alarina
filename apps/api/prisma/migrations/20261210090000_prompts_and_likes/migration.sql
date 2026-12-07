-- ADR 0046: profile prompts, and liking a specific photo or prompt with a comment.
CREATE TABLE "profile_prompts" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "prompt" VARCHAR(40) NOT NULL,
    "answer" VARCHAR(160) NOT NULL,
    "position" SMALLINT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "profile_prompts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "profile_prompts_user_id_prompt_key" ON "profile_prompts"("user_id", "prompt");
CREATE INDEX "profile_prompts_user_id_position_idx" ON "profile_prompts"("user_id", "position");
ALTER TABLE "profile_prompts" ADD CONSTRAINT "profile_prompts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "participant_profiles"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "interests" ADD COLUMN "liked_target" VARCHAR(60), ADD COLUMN "comment_encrypted" TEXT;
