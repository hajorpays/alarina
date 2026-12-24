-- ADR 0076: system health (incidents, failure counts, heartbeat)
CREATE TYPE "SystemComponent" AS ENUM ('API', 'DATABASE', 'REDIS', 'WORKERS', 'EMAIL');

CREATE TABLE "system_incidents" (
    "id" UUID NOT NULL,
    "component" "SystemComponent" NOT NULL,
    "severity" VARCHAR(8) NOT NULL,
    "reason" VARCHAR(40) NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "ended_at" TIMESTAMPTZ(3),
    CONSTRAINT "system_incidents_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "system_incidents_component_ended_at_idx" ON "system_incidents"("component", "ended_at");
CREATE INDEX "system_incidents_started_at_idx" ON "system_incidents"("started_at");

CREATE TABLE "system_failure_buckets" (
    "hour" TIMESTAMPTZ(3) NOT NULL,
    "source" VARCHAR(12) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "type" VARCHAR(60) NOT NULL,
    "count" INTEGER NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "system_failure_buckets_pkey" PRIMARY KEY ("hour", "source", "name", "type")
);
CREATE INDEX "system_failure_buckets_hour_idx" ON "system_failure_buckets"("hour");

CREATE TABLE "system_heartbeats" (
    "id" VARCHAR(20) NOT NULL,
    "beat_at" TIMESTAMPTZ(3) NOT NULL,
    "boot_at" TIMESTAMPTZ(3) NOT NULL,
    "since" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "system_heartbeats_pkey" PRIMARY KEY ("id")
);
