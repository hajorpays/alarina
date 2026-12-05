# ADR 0013 — Private participation, disclosure permissions and Trusted Circle

**Status:** Accepted · **Date:** 2026-11-09

## Context

Phase 3 turns an account into a private matchmaking participant. CLAUDE.md requires: no activation without the person's own consent (§3.2, invariant 2), unbundled consents (§6.3), short progressive onboarding (§6.4), field- and stage-level disclosure with a preview (§6.3, ADR 0005), an explicit revocable opt-in to platform-wide discovery (§6.8, invariant 9), and a Trusted Circle with revocable permission levels (§6.7).

## Decisions

**Lifecycle.** `participant_profiles.status`: `ONBOARDING → ACTIVE → WITHDRAWN` (and back to `ONBOARDING` on rejoin).

- _Join_ needs two separate consents, each recorded in `consent_records`: `MATCHMAKING_PARTICIPATION` and `PREFERENCE_PROCESSING`. Joining creates the profile, empty preferences, default disclosure rows and a pool setting of `OPTED_OUT`.
- _Activate_ only by the owner, only when required sections are complete (about you, matching details if enabled, intention, age range, children/smoking/drinking) and both consents are active. It grants the `PARTICIPANT` role.
- _Withdraw_ deletes the matching data (date of birth, area, gender fields, intention, preferences, faith, disclosure, pool setting), revokes Trusted Circle grants and pending links, removes `PARTICIPANT`, and withdraws the four participation consents. The account and the consent history remain.

**Sensitive fields.** Date of birth, `gender`, `seekingGender`, faith and faith importance are AES-256-GCM encrypted. They are returned only to the owner. Audit entries record field names, never values. The gender step is offered only when `MATCHING_ALLOWED_PAIRINGS` is configured (ADR 0002); otherwise those fields are refused and the pool view reports that introductions have not opened.

**Required answers** can be changed but not cleared, so an active profile cannot silently become incomplete.

**Faith** (ADR 0004) requires `SENSITIVE_DATA_FAITH` consent on every save. Removing it deletes both answers, withdraws the consent and resets faith disclosure to `HIDDEN`.

**Disclosure permissions.** Per field: `PREVIEW` (coarse, in the anonymous preview), `AFTER_MUTUAL` or `HIDDEN`. The allowed levels per field are defined once in `packages/shared` and enforced by the API.

| Field                                | Allowed                         | Default      |
| ------------------------------------ | ------------------------------- | ------------ |
| Age (band in preview, exact after)   | PREVIEW / AFTER_MUTUAL / HIDDEN | PREVIEW      |
| Area (broad)                         | PREVIEW / AFTER_MUTUAL / HIDDEN | PREVIEW      |
| Interests                            | PREVIEW / AFTER_MUTUAL / HIDDEN | AFTER_MUTUAL |
| Lifestyle (children, smoking, drink) | AFTER_MUTUAL / HIDDEN           | AFTER_MUTUAL |
| Faith                                | AFTER_MUTUAL / HIDDEN           | HIDDEN       |

Fixed rules: the intention is always in the preview (it is the basis of a suggestion), and the first name is always shared after mutual approval. Phone number, date of birth, nominator and network are never disclosable. `GET /privacy/disclosure-preview` renders exactly both stages with the same shared function the introduction engine will use (Phase 5).

**Pool opt-in.** `matchmaking_pool_settings.status`: `OPTED_IN / PAUSED / OPTED_OUT`, default `OPTED_OUT`.

- Opting in requires an `ACTIVE` profile and grants `PLATFORM_DISCOVERY`. Opting out withdraws it.
- A pause lasts a chosen number of days (maximum `POOL_MAX_PAUSE_DAYS`) and the maintenance job resumes it automatically.
- Being opted in is necessary but not sufficient. Someone is _considered_ only when the profile is active, they are opted in and available to meet, identity is `VERIFIED` (ADR 0007, Phase 4) and pairings are configured. The API returns plain-language blockers.

**Trusted Circle.** `trusted_circle` holds one row per participant–matchmaker pair, with a permission level and `ACTIVE`/`REVOKED` status.

- Matchmakers are added with a **single-use link** (`trust_invites`, stores a SHA-256 of the token, 7-day expiry, maximum 10 pending). The participant shares it, and the matchmaker accepts while signed in and named. Adding by phone number was rejected because it would reveal whether a number has an account.
- A one-tap shortcut adds the person whose invitation the participant accepted. The check is object-level: the invitation must have been accepted by the caller.
- Matchmakers see only the participant's name, permission and date (`GET /trusted-by`), and only while the participant's participation is live. Revocation is immediate.
- The permissions are recorded now. Their powers (recommendations, suggestions) arrive in Phases 4–5 and never include approving introductions or reading conversations.

## Consequences

- Photos are not in this phase. They need private storage, a scanning decision and their own disclosure consent (`PROFILE_PHOTO_DISCLOSURE`).
- Verification status is reported as `NOT_STARTED` until Phase 4 introduces `verification_records`. No one can be considered for introductions before then.
- Lagos areas are deliberately coarse (8 groups) so that an area plus an age band cannot single someone out.
