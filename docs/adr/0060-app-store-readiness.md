# 0060 — App Store readiness: a review world, a review sign-in, Sign in with Apple revoked on deletion

Status: Accepted (product owner, 2026-12-10)

## Context

Apple's reviewers need a working sign-in and enough of the app to see what it does. Ours signs
in by emailed code only, needs a Nigerian NIN before anyone is seen (ADR 0058), and must never show
a real member to someone outside the product. Apple also requires that deleting an account revokes
its Sign in with Apple authorisation (guideline 5.1.1(v)).

## Decision

1. **Review sign-in.** `APP_REVIEW_EMAIL` with `APP_REVIEW_CODE` (six digits): that one address
   gets the fixed code instead of an email. Expiry, single use, attempt limits and rate limits all
   still apply; no other address is affected. Off unless both are set; cleared after approval.
2. **A separate review world** (`users.review_demo`): the reviewer, five fictional demo singles and
   a fictional coordinator's circle, made by `node dist/cli/app-review.js setup` and deleted by
   `remove`.
   - It and real members never see each other anywhere: matching, open singles, Discover,
     circle listings and analytics. Friend codes and links don't cross between them.
   - It has no NIN to check, so its accounts are exempt from ID verification and from the
     messaging ID rule. They never show an "ID verified" chip.
3. **Sign in with Apple revoked on deletion.** At sign-in the app sends Apple's one-time
   authorisation code. The API exchanges it for a refresh token, stored encrypted against the
   hashed Apple account id, and revokes it when the account is deleted. It needs `APPLE_TEAM_ID`,
   `APPLE_KEY_ID` and `APPLE_PRIVATE_KEY`. A failure never blocks signing in or deleting.
4. **Privacy manifests** for the app and its widget; the version is 1.0.0.

## Consequences

- Submission steps and the App Privacy answers are in `docs/app-store-submission.md`.
- Tests: `app-store.e2e` (review sign-in, token removed on deletion), `open-pool.e2e` (the two
  worlds never meet), `apple-tokens.service.spec` (signed client secret, exchange, revoke).
