# ADR 0014 — Trust framework: identity verification, recommendations and credibility indicators

**Status:** Accepted · **Date:** 2026-11-10

## Context

Phase 4 delivers the four independent trust dimensions of CLAUDE.md §6.5. Two of them (relationship intention, lifestyle) were captured in Phase 3. This phase adds identity authenticity and social credibility, plus the indicators that describe them (§6.6). Several rules are already fixed:

- ADR 0007: identity must be `VERIFIED` before someone enters the matching pool; ambiguous results go to review and never suspend anyone automatically.
- ADR 0008: Smile ID (NIN + selfie), storing the result and provider reference only.
- CLAUDE.md §8 invariants 3–4: verification and recommendations are stored separately from users and from each other.

## Decisions

**Phone verification** is the existing OTP sign-in (`users.phone_verified_at`). It appears as the _Phone verified_ indicator and needs no new data.

**Identity verification — data.** `verification_records` holds one row per attempt.

- Stored: provider, our reference, status, `selfie_verified`, `dob_matches`, a short result code, the review reason or decision, and timestamps.
- `identity_hash` is a keyed HMAC of provider + document number. It is used only for duplicate-account detection and cannot be reversed.
- Never stored: the NIN, document or selfie images, or the provider's date of birth. They are compared or hashed in memory and then discarded.
- With Smile ID's hosted flow, the person enters the NIN and takes the selfie on the provider's page, so Alárinà never receives either.
- `NOT_STARTED` is the absence of a row.

**Identity verification — flow.**

- _Start_ needs a live participant profile with a date of birth, and an explicit `IDENTITY_VERIFICATION` consent on each start.
- Attempts are limited to `VERIFICATION_MAX_ATTEMPTS` (3) per `VERIFICATION_ATTEMPT_WINDOW_DAYS` (30), because each check costs money.
- Starting again replaces an unfinished attempt.
- If the provider cannot be reached, the attempt is closed as `PROVIDER_UNAVAILABLE`, is not counted, and the person is told. We never pretend it started.

**Identity verification — results.** Each result is applied once: only a `PENDING` row changes, under an advisory lock. Outcomes:

| Provider result                                                | Status                                         |
| -------------------------------------------------------------- | ---------------------------------------------- |
| No match                                                       | `FAILED` (the person may retry)                |
| Inconclusive, selfie not matched, or no date of birth          | `REQUIRES_REVIEW` (`PROVIDER_INCONCLUSIVE`)    |
| ID shows under 18                                              | `REQUIRES_REVIEW` (`UNDER_18_ON_DOCUMENT`)     |
| Date of birth differs from the declared one                    | `REQUIRES_REVIEW` (`DOB_MISMATCH`)             |
| Same document already verified or in review on another account | `REQUIRES_REVIEW` (`DUPLICATE_IDENTITY`)       |
| Otherwise                                                      | `VERIFIED` for `VERIFICATION_VALID_DAYS` (730) |

- The person is told only that the case is under review, never why. This avoids revealing that another account uses the same ID.
- Expiry is computed when the status is read, so it is correct without the maintenance job; the job also marks lapsed and abandoned rows `EXPIRED`.

**Date-of-birth lock.** While verification is `PENDING`, `REQUIRES_REVIEW` or `VERIFIED`, the date of birth cannot change (`DOB_LOCKED`). Leaving matchmaking expires every verification. A rejoin re-enters the date of birth, so an old result must not vouch for a new one.

**Reviewer queue.** `GET /admin/verifications` and `POST /admin/verifications/:id/decision` are restricted to `VERIFICATION_REVIEWER`, which `SUPER_ADMIN` must grant explicitly (least privilege).

- Cases are pseudonymous: case id, user id, provider reference, reason, the two booleans, result code, and any duplicate case ids. No name, phone, NIN, date of birth or matchmaking answers.
- Evidence is inspected in the provider's portal.
- A decision is a reason from a fixed list, and the reason determines approve or reject.
- Reviewers cannot decide their own case.
- Viewing the queue and every decision are audited.
- A rejection only means "not verified"; it never suspends anyone.

**Recommendations** (`recommendations` table, statuses `PENDING`, `ACCEPTED`, `DECLINED`, `REVOKED`).

- _Who can write one:_ only a matchmaker the participant has put in their Trusted Circle. Every level counts, because levels are cumulative. The recommendation is addressed by the trust grant id, so no one can be looked up.
- _Contents:_ one per friend; relationship, optional acquaintance length, optional note (encrypted, at most 500 characters).
- _The participant's consent:_ it reaches the record only when the participant accepts it. The first accept grants `RECOMMENDATION_DISCLOSURE`. The participant decides separately whether the note may be shown after mutual approval (`share_note`, default off).
- _What the author sees:_ `SENT` / `RESPONDED` / `WITHDRAWN`. Accepted and declined look the same, and a re-submission gets the same refusal either way, so a decline is never revealed.
- _Withdrawing:_ the author can withdraw (`REVOKED`); the participant can decline or later remove (`DECLINED`). Either way the note is deleted. Leaving matchmaking deletes all recommendations about the participant.
- _What others see:_ never the author's name. They see "From a colleague, known 3–10 years", plus the note only where allowed.

**Credibility indicators** (`credibilityIndicators` in `packages/shared`).

- The indicators are separate facts: _Phone verified_, _Identity verified_, _Selfie verified_ (only alongside identity), _Friend recommended_ or _Recommended by several friends_, and _Intention confirmed_.
- There is no score, and the wording never claims safety or character.
- A new disclosure field `RECOMMENDATIONS` (`PREVIEW` default / `AFTER_MUTUAL` / `HIDDEN`) controls the recommendation indicator and details.
- The other indicators are always in the anonymous preview. The disclosure preview renders all of this exactly as the introduction engine will (Phase 5).

**Providers.** `IdentityVerificationProvider` exposes `startSession` and returns an optional hosted `redirectUrl`; results go through `VerificationService.applyResult(NormalisedVerificationResult)`.

- Only a clearly labelled mock exists. It never produces a result on its own.
- A developer chooses the outcome through `POST /dev/verification/simulate`, which is authenticated and registered only in development or test with the mock active.
- Configuration refuses the mock in staging and production.
- The Smile ID adapter (session creation plus a signature-checked callback route) is blocked on the account.

## Consequences

- Nobody can be _considered_ in a deployed environment until the Smile ID adapter exists. Pairings must also be configured (ADR 0002).
- "Compatibility reviewed" arrives with the matching engine (Phase 5).
- Optional selfie-only re-verification, re-verification reminders before expiry, and notifying people of review outcomes (SMS/email) are not built yet. The status page shows the outcome.
- Verification records (result only) are kept while the account exists. They are deleted with it (privacy requests, Phase 6).
