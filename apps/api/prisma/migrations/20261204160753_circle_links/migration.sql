-- CreateTable
CREATE TABLE "circle_links" (
    "id" UUID NOT NULL,
    "circle_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "circle_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "circle_links_token_hash_key" ON "circle_links"("token_hash");

-- CreateIndex
CREATE INDEX "circle_links_circle_id_created_by_id_idx" ON "circle_links"("circle_id", "created_by_id");

-- AddForeignKey
ALTER TABLE "circle_links" ADD CONSTRAINT "circle_links_circle_id_fkey" FOREIGN KEY ("circle_id") REFERENCES "circles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "circle_links" ADD CONSTRAINT "circle_links_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
