# 0029 — Email + password and "Continue with Google"

- Status: Accepted (product owner, 2026-11-17)
- Refines: 0011 (phone OTP + server-side sessions), 0023 (email-first sign-in codes)

## Context

Typing a fresh code at every sign-in felt like friction. The product owner chose email +
password plus Google sign-in, so people can get started quickly and fill in their details
inside the app. Email codes stay, as proof of the address and for reset.

## Decision

**Passwords**

- Hashed with argon2id (`@node-rs/argon2` defaults: 19 MiB, 2 passes, 1 lane, per-hash salt).
- Rules (shared `passwordProblem`): 10–128 characters, no forced symbols (NIST SP 800-63B), a
  refusal list of the most-tried passwords, at least 4 distinct characters, no email local part.
- A password is set only after an email code proves the address: "Create an account" and
  "Forgot password?" both send a code, and `POST /auth/otp/verify` takes `newPassword`.
  Setting a password signs out every other device.
- `POST /auth/password/sign-in` gives one answer, `INVALID_CREDENTIALS`, for an unknown email,
  an account without a password, a wrong password, or paused password sign-in. One argon2
  verification runs on every path (against a dummy hash when needed), so timing doesn't reveal
  accounts either.
- After `PASSWORD_MAX_FAILURES` (10) wrong passwords in a row, password sign-in pauses for
  `PASSWORD_LOCK_MINUTES` (15), audited as `auth.password_locked`. Email codes keep working.
  IP throttling still applies.
- Phone accounts keep codes; passwords are for email sign-in only.

**Google** (web only for now)

- OpenID Connect authorization code flow with PKCE (S256), `state` and `nonce`, held in a
  10-minute httpOnly, SameSite=Lax cookie scoped to `/api/v1/auth/google`.
- Scopes: `openid email` only. No name, photo or contacts; the member gives those in the app.
- The ID token comes straight from Google's token endpoint over TLS with our client secret,
  so its claims are checked (issuer, audience, expiry, nonce, `email_verified`) without
  fetching signing keys (OpenID Connect Core 3.1.3.7).
- Stored: `users.google_sub_hash`, a keyed HMAC of `google:<sub>`, never the raw id.
- Matching: by linked Google id, then by the Google-verified email, which links Google to that
  existing account (audited `auth.google_linked`). If the email is already linked to a
  different Google account, sign-in is refused.
- A new account needs the person's own consent (18+, Terms and Privacy) first. The verified
  identity waits in `pending_google_sign_ins` (token hash in an httpOnly cookie, 15 minutes,
  single use, swept by the maintenance job). `/sign-in/google` asks for consent, then
  `POST /auth/google/complete` creates the account. Same rule for updated terms.
- Suspended accounts are refused (`/sign-in?google=unavailable`). Appeals still go through
  the email-code sign-in, which proves the address.
- `next` is limited to same-site paths (no open redirects).
- Config: `GOOGLE_SIGN_IN=off|mock|google`, plus `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
  The redirect URI is `<WEB_BASE_URL>/api/v1/auth/google/callback`. `mock` is a clearly
  labelled development stand-in (`/api/v1/dev/google`) and is refused in staging/production.

**Account deletion** removes the password hash and the Google link with the rest.

## Consequences

- Discretion: Alárinà appears in the person's Google account under third-party access, which
  anyone with access to that Google account could see. Google is optional; email + password
  is always offered alongside it.
- Reused passwords from other sites are a risk the refusal list only partly covers. A
  breached-password check (k-anonymity range API) can be added behind the same function.
- The native app has the same options: email + password, an email code, and Google.
  - Google there runs the same web OAuth client in a system browser session
    (`expo-web-browser`).
  - The app sends the SHA-256 of a random verifier as `challenge`. The callback returns to
    `alarina://google-auth` (or Expo Go's `exp://` in development only) with a sealed, 2-minute
    handoff. For a new person the handoff lasts 15 minutes, until they consent.
  - `POST /auth/google/native/exchange` or `/native/complete` releases a Bearer session only
    to whoever presents the verifier. An app that intercepts the redirect cannot use it, and a
    session token never appears in a URL.
  - Because the flow cookie is set at `start` and read at `callback`, the app opens `start` on
    the web origin (`EXPO_PUBLIC_WEB_URL`). In local development that means
    `WEB_BASE_URL` must be an address the phone can reach.
- Before launch: create the Google OAuth client, set the consent screen to the minimal scopes,
  and complete Google's brand verification.
