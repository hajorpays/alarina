# Implementation plan

Each task is a vertical slice: data model → service → API + authorisation → UI → tests → docs.

## Phase 1 — Foundation ✅

- [x] Monorepo (pnpm), TypeScript strict, Prettier, ESLint, EditorConfig
- [x] Docker Compose (Postgres 17, Redis 7), separate `alarina_test` database
- [x] Prisma foundation schema + migrations (append-only audit trigger, CHECK constraints)
- [x] Config validation (refuses mock providers / weak secrets in deployed envs)
- [x] Crypto service (HMAC lookup hashes, OTP hashing, AES-256-GCM, CSPRNG tokens)
- [x] Phone OTP auth with anti-enumeration, per-phone + per-IP limits, attempt lockout
- [x] Server-side sessions: device list, revoke one/all, idle + absolute expiry, suspension
- [x] Registration consent (18+ and terms), versioned
- [x] RBAC: roles, global guards, SUPER_ADMIN role management, audit-log review
- [x] Security middleware: Helmet, strict CORS, CSRF header, body limits, redacted logging, safe errors
- [x] Health/readiness endpoints, OpenAPI (non-production)
- [x] Web: landing, sign-in (phone → code → consent), account home with device management, draft legal summary, PWA manifest
- [x] Seed script with fictional Nigerian data
- [x] CI workflow, Dockerfiles, ADRs, architecture docs

## Phase 2 — Nominations & invitations (next)

1. Schema: `nominations`, `invitations`, `contact_suppressions`; limits config (ADR 0009).
2. `POST /nominations` (<60 s UX): validation, rate/abuse limits, duplicate detection, never reveal existing accounts.
3. Token generation (hash-only storage), expiry, single resend.
4. WhatsApp share flow (`wa.me`) + optional SMS via notification module; discreet templates.
5. Invitation landing page: explanation → OTP on nominated number → accept/decline → "don't contact me again".
6. Nominator status view (`DELIVERED`/`RESPONDED`; opt-in "let them know I joined").
7. BullMQ: invitation expiry job, delivery retries, dead-letter queue.
8. Termii adapter (pending account), email provider interface.
9. Tests: enumeration, limits, expiry, suppression, token tampering, cross-matchmaker isolation.

## Phase 3 — Private participation

Activation with consent bundle (separate, unbundled), progressive onboarding (10 steps), intentions (ADR 0003), preferences, faith with separate consent (ADR 0004), disclosure permissions with preview, pool opt-in/pause, Trusted Circle. **Blocked on product-owner decision for ADR 0002 pairings.**

## Phase 4 — Trust framework

Verification records + Smile ID adapter (NIN + selfie; mock first), reviewer queue, recommendations (consent-gated), credibility indicators (no single score).

## Phase 5 — Matching & all introduction paths

Rules engine (hard constraints → weighted score → explainable reasons; versioned), platform discovery job across unrelated networks, direct introductions, network referrals, multi-party facilitators/provenance, staged disclosure (ADR 0005), duplicate/declined-pair protection.

## Phase 6 — Communication & safety

Text-only messaging (ADR 0010), blocks, reports, safety admin console, privacy requests (access/correction/deletion), retention jobs.

## Phase 7 — Pilot readiness

Analytics (privacy-safe aggregates), load & security testing, monitoring/alerting, production deployment, legal sign-off, pilot readiness review.
