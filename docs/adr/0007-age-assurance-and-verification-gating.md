# ADR 0007 — Age assurance and identity-verification gating

**Status:** Accepted · **Date:** 2026-11-09

## Decision

- Date of birth is collected at participant onboarding; under-18s are blocked from participation.
- **Identity verification (status VERIFIED) is required before a participant enters the active matching pool.** It is not required to register, to act as a matchmaker, or to complete onboarding.
- If the provider-verified date of birth differs from the self-declared one, verification moves to `REQUIRES_REVIEW` for a VERIFICATION_REVIEWER. Ambiguous provider results never cause automatic suspension.
- Matchmaker-only accounts confirm they are 18+ by declaration at registration.

## Rationale

Everyone receiving an introduction can rely on the counterpart being identity-verified — central to the trust promise — while verification cost applies only to people actually entering matching.
