# MyAlárinà

Private, friend-powered matchmaking for Lagos. _Love finds you through your people._

Product brief: [CLAUDE.md](CLAUDE.md) · Decisions: [docs/adr](docs/adr/README.md) ·
Architecture: [docs/architecture](docs/architecture/overview.md) · Plan: [docs/implementation-plan.md](docs/implementation-plan.md)

## Repository

```
apps/api         NestJS API (/api/v1), Prisma schema & migrations
apps/web         Next.js web app (staff/admin + web fallback)
apps/mobile      Expo native app for iOS and Android (ADR 0025)
packages/shared  Shared types and rules (roles, phone, intentions)
docs/            ADRs, architecture, compliance, deployment
infra/           Local infrastructure helpers
```

## Local setup

Requirements: Node 22+, pnpm 10, Docker.

```bash
pnpm install
docker compose up -d                      # Postgres on :5433, Redis on :6379
cp apps/api/.env.example apps/api/.env    # then fill the three secrets (command in the file)
cp apps/web/.env.example apps/web/.env.local
pnpm --filter @alarina/shared build
pnpm db:migrate                           # apply migrations
pnpm db:seed                              # fictional users; super admin +2348000000001
pnpm dev                                  # API :4000, web :3000
```

Development uses a **mock SMS provider** — nothing is sent. Codes are visible at
http://localhost:3000/api/v1/dev/sms-outbox (development only; never logged). API docs:
http://localhost:4000/api/docs.

Invitation SMS and the maintenance job (expiry, retention) run on BullMQ workers inside the API
process (`RUN_WORKERS=true`), so Redis must be running. Try the nomination journey by signing in as
the fictional matchmaker `08000000002`, opening **Nominate a friend**, and opening the generated
`/i/<token>` link in a private window.

## Checks

```bash
pnpm lint && pnpm typecheck
pnpm test          # unit tests (shared, api, web)
pnpm test:e2e      # API integration tests against alarina_test
pnpm build
```
