# 0050. Security hardening before the pen test: staff second factor, shared rate limits, email caps

Date: 2026-12-06 · Status: Accepted

## Context

Before an external penetration test we reviewed the code against the pen-test scope. The list of
gaps is in `docs/compliance/security-controls.md`. Five of them are fixed in code here, ordered by
how badly they could be abused.

## Decision

- **Staff second factor.** Every staff (admin) route needs a session that has passed a code from
  an authenticator app (TOTP, RFC 6238: 6 digits, 30 seconds, one step of drift allowed).
  - Setup happens on the first staff sign-in. The app opens the authenticator directly; the web
    page shows the key to type.
  - The secret is encrypted with the field key. A code works only once (the last used step is
    stored).
  - Replacing the app needs a session that already passed the current one, so a stolen password
    alone can't swap it.
  - Wrong codes are audited (`staff_2fa.failed`) and limited to 5 a minute per account.
  - Confirming your password (step-up, ADR 0020) keeps the second factor passed on that device.
  - A SUPER_ADMIN can reset a colleague's app (`POST /admin/staff/:userId/reset-2fa`), with
    step-up and the second factor, never their own. It ends their sessions. The answer is the
    same for "no such account" and "not staff".
  - `STAFF_2FA_REQUIRED`: when unset it is on everywhere except development and tests.
  - New: table `staff_totp` and `sessions.two_factor_at` (migration
    `20261215090000_staff_two_factor`).
- **Shared, per-account rate limits.** Counts live in Redis (an atomic Lua script), so limits
  hold across API instances. Tests keep in-memory counts. The limiter now runs after the session
  guard: a signed-in member is limited per account, and anyone else per IP. Many Nigerian users
  share a carrier IP, and only a session the server resolved counts, so a made-up token never
  earns a fresh allowance.
- **Email pumping.**
  - Each route that emails a code to a typed address (`@SendsEmail()`: sign-in codes, guest
    nomination and recommendation codes, invitation acceptance codes) shares an allowance of 20
    sends an hour per IP or account. This is on top of each route's per-minute limit.
  - One address can be sent at most `OTP_MAX_PER_DAY` (default 15) codes in 24 hours, whatever
    they're for.
- **No tokens in logs.** Logged request paths drop the query string and replace any segment that
  looks like a secret (for example a guest's private `/guest/nominations/<token>` link) with
  `:token`.
- **Daily "Interested" cap under parallel taps.** Interests take a per-sender lock before the pair
  lock, so requests sent at the same moment can't all pass the daily cap.
- **Web Content-Security-Policy and HSTS.**
  - `src/middleware.ts` gives every page request a fresh nonce. Next.js puts it on its own
    scripts, and the policy allows scripts only with that nonce (`'strict-dynamic'`). An injected
    `<script>` or inline handler (`onerror=`) never runs; a headless-Chrome check confirmed the
    block.
  - Every page now renders per request (`connection()` in the root layout), because a static page
    would carry no nonce.
  - No plugins, no `<base>` hijack, forms only to us, never framed. Connections go only to us and
    the realtime socket. Inline style attributes stay allowed (React `style` props).
- **Apple sign-in tokens are single-use.** The SHA-256 of each accepted token is kept 15 minutes
  (`used_identity_tokens`, migration `20261216090000_used_identity_tokens`, swept by maintenance),
  so a copied token and nonce can't sign in again.
- **Verified app links.**
  - When `EXPO_PUBLIC_WEB_URL` is https, `app.config.ts` adds iOS Associated Domains and Android
    auto-verified intent filters for `/i/`, `/c/`, `/p/`, `/r/` and `/f/`.
  - The web serves `/.well-known/apple-app-site-association` (`APPLE_TEAM_ID`) and
    `/.well-known/assetlinks.json` (`ANDROID_CERT_SHA256`). Each answers 404 until set.
  - A tapped link then opens Alárinà itself; no other app can claim it as it could
    `alarina://`.
- **No Android backups** of app data (`android.allowBackup: false`).
- **Field-key rotation.**
  - New values can be written with a named key (`FIELD_ENCRYPTION_KEYS`,
    `FIELD_ENCRYPTION_KEY_ID`), as `v2.<keyId>.…`. Values under the original key (`v1.…`) still
    read.
  - `rotate-field-keys` re-encrypts every `*Encrypted` column (found from the Prisma schema) under
    the current key.
  - Steps are in `docs/deployment.md`. Separate keys per data category, held in KMS, can build on
    this.
- **Least-privilege database roles.** `infra/postgres/roles.sql`: the API connects as
  `alarina_app`, which has rows only, no DDL or TRUNCATE, and no UPDATE or DELETE on audit logs.
  Migrations run as `alarina_migrator`.

## Consequences

- Staff must install an authenticator app before their first staff sign-in on staging and
  production. A lost phone needs another super admin, so keep at least two super admins.
- The web setup page shows a typed key, not a QR code (no new dependency). On a phone the link
  opens the authenticator app directly.
- Rate-limit headers and 429 answers are unchanged for clients.
- Web pages are no longer prerendered; each is rendered per request (small client pages, so the
  cost is low). Put a CDN in front only for `/_next/static`.
- Verified links need the Apple Team ID, the Android signing fingerprint and an https web domain
  before they do anything.
