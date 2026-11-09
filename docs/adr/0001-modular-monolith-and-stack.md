# ADR 0001 — Modular monolith, stack and repository layout

**Status:** Accepted · **Date:** 2026-11-09

## Context

CLAUDE.md §7 requires a modular monolith (no premature microservices) with Next.js, NestJS, Prisma, PostgreSQL, Redis/BullMQ and S3-compatible storage.

## Decision

- **pnpm workspace monorepo**:
  - `apps/api` — NestJS REST API under `/api/v1`; OpenAPI at `/api/docs` (non-production only).
  - `apps/web` — Next.js (App Router) + Tailwind, mobile-first. Route groups separate the public, matchmaker, participant and admin experiences.
  - `packages/shared` — framework-free TypeScript: enums, phone normalisation and shared constants used by both apps.
- Prisma schema lives in `apps/api/prisma`. One PostgreSQL database; module boundaries are enforced in code (one Nest module per domain), not by separate databases.
- Business logic lives in API services — never in React components or stored procedures.
- Local dependencies (Postgres, Redis) run via `docker-compose.yml`.
- TypeScript strict mode everywhere.

## Consequences

A single deployable API and web app. Modules can be extracted later if load or team structure justifies it.
