-- Staff second factor: an authenticator app (TOTP) for every staff account.
ALTER TABLE "sessions" ADD COLUMN "two_factor_at" TIMESTAMPTZ(3);

CREATE TABLE "staff_totp" (
  "user_id" UUID NOT NULL,
  "secret_encrypted" TEXT NOT NULL,
  "confirmed_at" TIMESTAMPTZ(3),
  "last_used_step" BIGINT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "staff_totp_pkey" PRIMARY KEY ("user_id")
);
ALTER TABLE "staff_totp" ADD CONSTRAINT "staff_totp_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
