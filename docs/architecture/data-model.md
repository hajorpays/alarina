# Data model

Phase 1 implements the **foundation** tables. The remaining entities are designed here so that
direct introductions, cross-network referrals, multi-party facilitation and platform discovery are
first-class from the start; each is migrated in with its vertical slice.

## Implemented (Phase 1)

| Table             | Purpose                                                      | Sensitive fields & protection                    |
| ----------------- | ------------------------------------------------------------ | ------------------------------------------------ |
| `users`           | Account only — no matchmaking data                           | Phone: HMAC lookup hash + AES-256-GCM ciphertext |
| `user_roles`      | MATCHMAKER / PARTICIPANT / admin roles                       | —                                                |
| `otp_challenges`  | Sign-in codes; not linked to users (no enumeration)          | Code stored as HMAC bound to challenge           |
| `sessions`        | Server-side sessions                                         | Token stored as SHA-256 only                     |
| `consent_records` | Versioned consent ledger                                     | —                                                |
| `audit_logs`      | Append-only trail (DB trigger blocks UPDATE/DELETE/TRUNCATE) | Metadata must exclude PII/secrets                |
| `feature_flags`   | Operational toggles                                          | —                                                |

> `admin_users` from CLAUDE.md §8 is modelled as `users` + admin `user_roles` (ADR 0011) — one identity, least-privilege roles.

## Planned entities

```mermaid
erDiagram
  users ||--o{ nominations : "nominates (as matchmaker)"
  nominations ||--|| invitations : creates
  invitations }o--o| users : "accepted by (after OTP)"
  users ||--o| participant_profiles : "activates own"
  participant_profiles ||--|| participant_preferences : has
  participant_profiles ||--|| matchmaking_pool_settings : "opt-in / pause"
  participant_profiles ||--o{ disclosure_permissions : controls
  users ||--o{ verification_records : "verifies (result only)"
  participant_profiles ||--o{ recommendations : receives
  users ||--o{ recommendations : writes
  participant_profiles ||--o{ trusted_circle : grants
  match_candidates }o--|| participant_profiles : "party A"
  match_candidates }o--|| participant_profiles : "party B"
  introduction_proposals ||--|{ introduction_parties : "exactly 2"
  introduction_proposals ||--o{ introduction_facilitators : "0..n"
  introduction_proposals |o--o| match_candidates : "PLATFORM_DISCOVERED"
  network_referrals |o--o| introduction_proposals : "leads to"
  introduction_proposals ||--o{ disclosure_events : records
  introduction_proposals ||--o| conversations : "opens on mutual approval"
  conversations ||--o{ messages : contains
  users ||--o{ blocks : creates
  users ||--o{ reports : files
  reports ||--o| safety_incidents : escalates
  users ||--o{ privacy_requests : submits
  contact_suppressions }o--o{ invitations : "checked before send"
```

### Key design rules

- **Nomination ≠ profile.** `nominations`/`invitations` store the minimum contact data (encrypted + HMAC hash), never a participant profile. Accepting requires OTP on the nominated number (ADR 0009).
- **Profiles activate only by the owner**, after the required `consent_records` exist; activation grants PARTICIPANT.
- **Pool membership** (`matchmaking_pool_settings`) is an explicit, revocable, audited opt-in; discovery also requires `verification_records.status = VERIFIED` (ADR 0007).
- **`introduction_proposals.type`**: DIRECT_INTRODUCTION, NETWORK_REFERRAL, MULTI_PARTY_INTRODUCTION, PLATFORM_DISCOVERED, PARTICIPANT_REQUESTED. PLATFORM_DISCOVERED has no initiator/facilitator/referral and stores engine version, eligibility snapshot and reasons (ADR 0006).
- **`introduction_parties`**: one row per proposed participant with its own stage and response — approval is never shared or inferred.
- **Phase 5 (ADR 0015):** `match_scores` is folded into `match_candidates`, and `introduction_responses` into `introduction_parties` (`response`, `responded_at`). `disclosure_events` and `blocks` are implemented. `introduction_proposals.pair_key` holds the order-independent pair, used for duplicate and history checks.
- **Phase 6 (ADR 0016):** `conversations` (one per confirmed proposal; `status` OPEN/CLOSED with `close_reason` BLOCKED/ENDED/ACCOUNT_DELETED/SAFETY_ACTION), `conversation_members` (exactly the two parties; `last_read_at`), `messages` (encrypted body), `reports` (copied, encrypted evidence; `retain_until`, `legal_hold`), `safety_incidents` (reason-coded decisions, including REINSTATED) and `privacy_requests`. `users` gains `matching_restricted_at` and `deleted_at`. CHECK constraints keep closed/resolved/completed/deleted fields consistent and forbid self-reports. There is no FK path from a matchmaker or facilitator to `messages`.
- **`network_referrals`** is the single referral entity (A refers B to C); `introduction_facilitators` records every intermediary's role without granting data access.
- **Pair history**: a unique, order-independent pair key on proposals prevents duplicates and blocks re-proposing declined pairs.
- **Sensitive preference fields** (`gender`, `seeking_gender`, faith) are application-encrypted; matching decrypts in-process only (ADRs 0002, 0004).
- **Messages** are reachable only through `conversations` whose two members are the approved parties; no matchmaker relation exists in that path.
