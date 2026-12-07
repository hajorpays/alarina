# 0051 — No passwords: email codes, and the phone stays signed in

- Status: Accepted (product owner, 2026-12-06)
- Supersedes: the password parts of 0029. Refines: 0011 (sessions), 0023 (email codes), 0025
  (native Bearer sessions), 0050 (staff step-up).

## Context

The product owner wants Alárinà to work like WhatsApp: no password, and once you're in on your
phone you stay in. A person signs in again only after signing out on purpose.

This also improves security, because there's no password to guess, reuse from another site's
leak or steal from our database. An email code could already reset a password, so the inbox was
already the real key. This makes it the only key.

## Decision

**Ways in.** An email code, "Continue with Google" or "Sign in with Apple" (0029, 0035). The
same code flow serves new and returning people: a new person is asked for consent after the
code. Passwords are removed:
- `POST /auth/password/sign-in` and the `newPassword` option on `POST /auth/otp/verify` are gone.
- Stored password hashes and their counters are dropped (migration `20261217090000_no_passwords`).
- `EMAIL_CODE_SIGN_IN`, `PASSWORD_MAX_FAILURES` and `PASSWORD_LOCK_MINUTES` are gone.

**Staying signed in.**
- Phone sessions (the native app's Bearer token, 0025) never expire while the app is used. A
  phone unused for `APP_SESSION_IDLE_DAYS` (default 180) is signed out.
- Signing out, "Sign out of all devices", deleting the account, suspension and support sign-out
  (0020) still end sessions at once.
- Web sessions keep 0011's limits (30 days, or 7 days unused), because browsers are often shared.
- Staff sessions keep 0050's limits (12 hours, or 1 hour unused) and the authenticator code.

**Face ID or fingerprint on every return.** The app asks on every launch, and again after
**30 seconds** in the background. The 30 seconds cover a quick switch to copy a code or share a
link. If several tries fail, the phone's passcode is the fallback. A phone with no screen lock
set up can't be asked. The lock is on by default; a member can turn it off in You.

**Confirm it's you (step-up, 0020).**
- `POST /auth/reauth/code` emails a code to the signed-in account's own address. It always
  goes to that address; the caller can't choose another.
- `POST /auth/reauth {code}` starts a fresh session and ends the old one.
- Codes use their own purpose (`REAUTH`), so a sign-in code can't confirm an action and a
  confirm code can't sign in.
- On the web, staff are sent to sign in again.

**Email security matters more now.** The sign-in alert email still goes out on every new
session (0050). Its advice now says to sign out of every device and secure the email account.
There's no password to change.

## Consequences

- A lost, unlocked phone stays signed in. The lock, "Sign out of all devices" on another device,
  and support sign-out cover it.
- Anyone who controls a member's email can sign in as them. This was already true, because an
  email code could reset a password.
- Old app builds that call password sign-in get 404. Nothing has been released to stores yet.
