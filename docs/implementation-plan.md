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

## Phase 2 — Nominations & invitations ✅ (see ADR 0012)

- [x] Schema: `nominations`, `invitations`, `contact_suppressions` with CHECK constraints; limits config (ADR 0009)
- [x] Matchmaker onboarding (preferred name, `PATCH /auth/me`)
- [x] `POST /nominations`: validation, per-nominator day/month limits, own-duplicate detection, one generic refusal for every contact-level block (suppression, decline cooldown, contact cap) — never reveals existing accounts
- [x] Hash-only, expiring tokens; one resend after 3 days with token rotation; withdraw
- [x] WhatsApp share flow (`wa.me` + copy) shown once; optional discreet SMS via the notification queue
- [x] Invitation page `/i/<token>`: explanation → OTP on the nominated number → consent → accept, or decline with optional "don't contact me again"
- [x] Nominator status view (`SENT`/`RESPONDED`/`JOINED` only with opt-in/`EXPIRED`/`WITHDRAWN`)
- [x] BullMQ: idempotent invitation SMS with retries/backoff + dead-letter queue; 15-min maintenance job (expiry, retention redaction/deletion, OTP/session purge)
- [x] Tests: enumeration, limits, expiry, suppression, token tampering, cross-matchmaker isolation, retention
- [ ] Termii adapter — blocked on account/sender-ID approval (mock provider in development)
- [ ] Email provider interface — deferred until an email-based flow exists (Phase 3 email verification)

## Phase 3 — Private participation ✅ (see ADR 0013)

- [x] Join with two separate consents (participation, preference processing); profile in ONBOARDING, never active without the owner
- [x] Ten-step progressive onboarding (about you, phone, identity status, intentions, age & area, values & lifestyle, interests, privacy, trusted circle, review)
- [x] Intentions with ADR 0003 openness flags and availability confirmation; marriage timeline
- [x] Preferences: age range, areas, lifestyle, values, deal-breakers, interests (partial updates; required answers cannot be cleared)
- [x] Faith optional with its own consent; removal deletes it (ADR 0004)
- [x] Field/stage disclosure permissions with an exact two-stage preview
- [x] Activation (grants PARTICIPANT), withdrawal (deletes matching data, revokes grants and consents), rejoin
- [x] Platform-discovery opt-in / pause (auto-resume) / opt-out with plain-language blockers
- [x] Trusted Circle: single-use links, one-tap add of your inviter, change/revoke, matchmaker "trusted by" view
- [x] Tests: consent gating, under-18, encryption, ADR 0002 gating, validation, disclosure, activation, pool, withdrawal, trust IDOR/expiry/self
- [ ] Gender / introduction-preference step — built, hidden until `MATCHING_ALLOWED_PAIRINGS` is set after legal advice (ADR 0002)
- [ ] Optional photos — deferred (needs private storage, scanning and `PROFILE_PHOTO_DISCLOSURE`)

## Phase 4 — Trust framework ✅ (see ADR 0014)

- [x] Phone verification surfaced as an indicator (OTP sign-in)
- [x] `verification_records` (result + reference only; keyed document hash for duplicates), consent per start, attempt limits, expiry, date-of-birth lock
- [x] Provider interface + clearly labelled mock with a dev-only, authenticated simulator; mock refused in staging/production
- [x] Automatic outcomes: verified / failed / review (date-of-birth mismatch, under-18 on ID, duplicate document, inconclusive) — never auto-suspension
- [x] Reviewer queue for VERIFICATION_REVIEWER only: pseudonymous cases, reason-coded decisions, no self-review, audited views and decisions
- [x] Recommendations from Trusted Circle members, accepted or declined by the participant; author sees SENT/RESPONDED/WITHDRAWN only; author never disclosed
- [x] Credibility indicators (separate facts, no score) and a `RECOMMENDATIONS` disclosure field in the two-stage preview
- [x] Pool: "considered" now requires a real VERIFIED status
- [x] Web: verification page and onboarding step, recommendations inbox, write-a-recommendation, trust card, reviewer queue
- [x] Tests: consent, limits, provider failure, idempotency, duplicates, review RBAC/self-review/audit, DOB lock, expiry/withdrawal, recommendation IDOR, decline secrecy, note deletion, disclosure
- [ ] Smile ID adapter + signed callback route — blocked on account (mock in development)
- [x] Review-outcome notifications (ADR 0019)
- [ ] Re-verification reminders before expiry

## Phase 5 — Matching & all introduction paths ✅ (see ADR 0015)

- [x] Shared rules engine `rules-v1`: two-way hard constraints, configurable weights, disclosure-aware explainable reasons (unit-tested)
- [x] Readiness: active + consents + VERIFIED + available + not paused; discovery also needs opt-in + PLATFORM_DISCOVERY consent
- [x] Platform discovery across unrelated networks (BullMQ `matching` job + audited admin trigger); no repeats, blocks honoured, open-introduction cap
- [x] Direct introductions (trusted-circle grants and own nominees), queued until both are ready, quiet expiry, duplicate pairs never re-proposed
- [x] Network referrals A→C via single-use links; suggest / pass on once (multi-party) / decline / revoke; participant help requests
- [x] Provenance: initiator, referring matchmakers, facilitators; admin provenance views (opaque ids, audited)
- [x] Independent responses; full re-check before disclosure; PREVIEW/MUTUAL disclosure events; one "didn't move forward" ending
- [x] Blocking from an introduction; block list and unblock (never re-proposes)
- [x] Hooks: withdrawal, discovery opt-out and Trusted Circle removal/downgrade close or revoke what they should
- [x] Retention: notes purged 30 days after closing; unjoined nominees' suggestions deleted with the nomination
- [x] Web: introductions list and detail (preview, what you share, approve/decline/step back/block), suggest two friends, referrals hub, referral link page, help requests, home cards
- [x] Tests: §14 scenarios (unrelated A/X discovery, A→C→D referral, direct introduction), opt-in/pause/opt-out, hard constraints, decline secrecy, expiry, re-check, blocking, withdrawal, IDOR, list scoping, limits, multi-party provenance, revocation, admin RBAC/audit
- [ ] Engine runs only once `MATCHING_ALLOWED_PAIRINGS` is set (ADR 0002 — legal advice)
- [x] Introduction notifications: discreet SMS (ADR 0019)
- [x] Conversation on confirmation — Phase 6

## Phase 6 — Communication & safety ✅ (see ADR 0016)

- [x] Conversations opened on mutual approval; membership-only access (404 for everyone else, admins included)
- [x] Separate MESSAGING consent; text-only, sanitised, encrypted at rest; daily cap + throttle; paging and unread counts
- [x] Lifecycle: block / safety action → unavailable; step back / end all / account deletion → ended; leaving matchmaking keeps conversations
- [x] Reports from introductions or conversations, optional block, evidence copied and encrypted, reporter sees RECEIVED/REVIEWED only, daily limit
- [x] Safety console: pseudonymous queue, purpose-coded audited case opening, self-review blocked, reason-coded decisions (no action / remove from matching / suspend), reinstatement, SUPER_ADMIN legal hold
- [x] Privacy rights: self-serve export (excludes reports about you), correction/objection support queue (no self-handling), consent withdrawal, immediate self-serve deletion with re-auth and tombstone
- [x] Retention: closed-conversation messages (90 d), report content (365 d unless held), privacy details (90 d after completion), tombstones (365 d)
- [x] Web: messages list and thread, report form, privacy page, safety console, support queue, home cards
- [x] Tests: consent gate, IDOR for non-members/admins, block/withdraw/close-all states, reports + limits, RBAC, audit, self-review, restrict/suspend/reinstate, legal hold, export contents, support queue, deletion, retention
- [x] Real-time delivery over WebSockets (ADR 0017): ticket auth, origin allow-list, signals only, presence and typing between the two members, disconnect on sign-out/suspension/deletion, 60 s recheck, Redis adapter for multiple instances
- [x] New-message notifications for members outside the app (ADR 0019)
- [x] Breach-response runbook (Phase 7: `docs/operations/incident-response.md`)
- [ ] Member-facing appeal form
- [ ] Retention periods confirmed by counsel

## Phase 7 — Pilot readiness (see ADR 0018 and `docs/pilot-readiness.md`)

- [x] Pilot analytics: on-request aggregates, small-cell and complementary suppression, OK / NO_DATA / NOT_TRACKED, hypotheses beside actuals, platform-discovered reported separately; ANALYST/SUPER_ADMIN only, audited; dashboard at `/analytics`
- [x] Monitoring: token-protected Prometheus endpoint, route-template labels, queue/realtime/process metrics, PII-safe `ErrorReporter`, alert rules (`docs/operations/monitoring.md`)
- [x] Load test script and local baseline (`docs/operations/load-test.md`)
- [x] Dependency audit: postcss override, zod 4; deepmerge-ts accepted (`docs/compliance/security-controls.md`)
- [x] Security-controls review against §10, with gaps
- [x] Runbooks: incident response and NDPA breach, restore with deletion ledger and `replay-deletions`
- [x] DPIA draft for counsel; pilot readiness review against §19
- [x] Out-of-app nudges (ADR 0019): transactional outbox, one generic SMS, per-category choices, quiet hours, spacing and daily cap, relevance and "seen" re-checks, retries without false success, privacy-page settings, export and deletion
- [ ] Staging deployment, staging load test, external penetration test, first restore drill
- [x] `pnpm audit` and secret scanning in CI (first run pending)
- [x] Pilot operations controls (ADR 0020): pause switches, staff step-up, support sign-out, suspension appeals, feedback, re-verification reminders
- [ ] Counsel sign-off (DPIA, retention, transfers, notices) and ADR 0002 pairings
