# System architecture

## Shape

```
                ┌────────────────────────── apps/web (Next.js, PWA) ──────────────────────────┐
 Browser ──────▶│ (public) landing · sign-in · legal     /home  (matchmaker + participant)    │
                │ /admin (Phase 6)                     same-origin proxy  /api/* ─────────┐   │
                └─────────────────────────────────────────────────────────────────────────┼───┘
                                                                                          ▼
                ┌──────────────────────── apps/api (NestJS modular monolith) ──────────────────┐
                │ Guards: Throttler → CSRF → SessionAuth → Roles → (resource policy in service) │
                │ Modules: auth · admin · audit · consent* · nominations* · participants*      │
                │          trust* · matching* · introductions* · referrals* · messaging*       │
                │          safety* · privacy* · notifications* · analytics*   (*later phases)  │
                │ Providers (interfaces + mocks): sms · email* · identity* · storage*          │
                └───────────┬───────────────────────────┬───────────────────────────┬──────────┘
                            ▼                           ▼                           ▼
                     PostgreSQL (Prisma)          Redis + BullMQ*           S3-compatible storage*
```

`packages/shared` holds framework-free types and rules both apps need (roles, phone normalisation,
intention compatibility, API contracts).

## Module responsibilities (target)

| Module                    | Owns                                                                    | Phase          |
| ------------------------- | ----------------------------------------------------------------------- | -------------- |
| auth                      | OTP challenges, sessions, account registration consent                  | 1 ✅           |
| admin                     | Role grants, audit-log review, later: ops consoles                      | 1 ✅ (partial) |
| audit                     | Append-only audit trail (DB trigger enforced)                           | 1 ✅           |
| nominations               | Nominations, invitations, contact suppression, limits                   | 2              |
| notifications             | Provider-abstracted SMS/email/WhatsApp-link, discreet templates, queues | 2              |
| consent / privacy         | Consent ledger, disclosure permissions, privacy requests                | 3              |
| participants              | Profiles, preferences, intentions, pool opt-in/pause                    | 3              |
| trusted-circle            | Trusted matchmakers and permission levels                               | 3              |
| trust                     | Verification records, recommendations, credibility indicators           | 4              |
| matching                  | Eligibility rules, scoring, candidates (engine versioned)               | 5              |
| introductions / referrals | Proposals, parties, facilitators, responses, staged disclosure          | 5              |
| messaging / safety        | Conversations, messages, blocks, reports, incidents                     | 6              |
| analytics                 | Privacy-safe aggregates                                                 | 7              |

## Authentication & authorisation

- **Identity** comes only from the server-side session (HttpOnly cookie → SHA-256 → `sessions`). Client-supplied user IDs are never used to decide access. (ADR 0011)
- **Layered checks** on every request:
  1. IP throttling (global; tighter on OTP routes).
  2. CSRF header on state-changing methods.
  3. Session authentication (default-on; `@Public()` opt-out).
  4. Role check (`@Roles(...)`) — coarse capability.
  5. **Object-level policy in the service layer** — e.g. a session can only be revoked by its owner; other users' objects return 404, indistinguishable from non-existent ones.
- **PARTICIPANT is never granted by anyone but the person** (Phase 3 activation). Admins cannot grant it — enforced in API and tested.

## Privacy boundaries (enforced as the domain is built)

| Actor                    | Can                                                                                                                       | Can never                                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Matchmaker / facilitator | Create nominations/proposals/referrals they initiate; see coarse status (`DELIVERED`/`RESPONDED`, `IN_PROGRESS`/`CLOSED`) | See preferences, decline reasons, conversations, verification evidence, whether a contact already has an account |
| Participant              | Manage own profile, consents, disclosures; respond to own introductions                                                   | See the other party before mutual approval; see nominators/referral chains unless authorised                     |
| Platform matching        | Evaluate opted-in, eligible, verified participants across all networks                                                    | Notify, disclose or contact anyone at Stage 0                                                                    |
| Admin (by role)          | Least-privilege operations, all audit-logged                                                                              | Read messages routinely; bypass consent or mutual approval                                                       |

## Provider strategy

Every external capability has an interface, a mock for dev/test, and a real adapter added when credentials exist. Startup validation **refuses mock providers in staging/production**. (ADR 0008)

## Deployment

See [../deployment.md](../deployment.md).
