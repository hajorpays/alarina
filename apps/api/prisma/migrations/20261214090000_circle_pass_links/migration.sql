-- ADR 0049: one-use pass links for friends not on MyAlárinà yet.
CREATE TABLE "circle_pass_links" (
  "id" UUID NOT NULL,
  "circle_id" UUID NOT NULL,
  "token_hash" TEXT NOT NULL,
  "days" SMALLINT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "used_at" TIMESTAMPTZ(3),
  "used_by_id" UUID,
  "revoked_at" TIMESTAMPTZ(3),
  CONSTRAINT "circle_pass_links_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "circle_pass_links_token_hash_key" ON "circle_pass_links"("token_hash");
CREATE INDEX "circle_pass_links_circle_id_idx" ON "circle_pass_links"("circle_id");
ALTER TABLE "circle_pass_links" ADD CONSTRAINT "circle_pass_links_circle_id_fkey" FOREIGN KEY ("circle_id") REFERENCES "circles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "circle_pass_links" ADD CONSTRAINT "circle_pass_links_used_by_id_fkey" FOREIGN KEY ("used_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
