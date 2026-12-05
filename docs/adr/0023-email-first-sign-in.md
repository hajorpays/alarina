# ADR 0023 — Email-first sign-in and notifications

**Status:** Accepted · **Date:** 2026-11-11 · Amends ADRs 0011 (phone OTP), 0019 (nudges) and 0022 (email acceptance)

## Context

The product owner wants **email to be the main channel for the MVP**, because every SMS costs money. With **Brevo** as the email provider, email costs nothing per message within the plan.

ADR 0022 added email invitations, but every account still signed in with an SMS code, including email nominees, who verified a phone after accepting. Nudges (ADR 0019) were SMS only.

## Decisions

### Accounts and sign-in

- An account can sign in with an **email address**, a **phone number**, or both.
  - `users.email_hash`, `email_encrypted` and `email_verified_at` were added.
  - `phone_hash` and `phone_encrypted` are now nullable.
  - The CHECK constraint `users_has_contact` requires at least one contact.
  - Migration: `20261111120000_email_sign_in`. It's additive, and every existing member keeps their phone.
- `POST /auth/otp/request` and `/auth/otp/verify` take `email` **or** `phone`. Email is the default on the sign-in screen, with "Use a phone number instead".
- Addresses are trimmed and lower-cased before they are hashed. "Ada@Example.com" and "ada@example.com" are the same account.
- `otp_challenges.phone_hash` is renamed `contact_hash`. Every existing protection applies unchanged per contact:
  - codes are HMAC-hashed and single-use;
  - the resend wait, the hourly cap and the attempt lockout;
  - the same neutral response whether or not an account exists;
  - a failed send deletes the challenge and reports the failure.
- The code email is discreet:
  - subject "123456 is your Alárinà code";
  - no mention of dating, matches or introductions.
- `MeResponse` has `phoneMasked` and `emailMasked`, either of which may be null.

### Invitations (amends ADR 0022)

- An email invitation is accepted with a **code emailed to the invited address**, and that address becomes the account's sign-in. No phone and no SMS are needed.
- The visitor still can't choose where the code goes: it always goes to the contact the nominator entered. `accept/code` now returns `{ channel, sentTo, resendAfterSeconds }`.
- If someone already has an account with that email, accepting signs them into it.
- Phone invitations (WhatsApp or SMS) still need a code to the nominated number. To keep SMS costs down, email is the default choice on the nominate form.

### Notifications (amends ADR 0019)

- A nudge goes **by email when the account has one**, otherwise by SMS.
- The email has the same single generic wording ("You have an update on Alárinà") with a link to `/home`.
- Quiet hours, daily caps, spacing, opt-outs and coalescing apply unchanged.

### Other consumers

- **Support sign-out** accepts a phone number or an email, and stays non-enumerating.
- **Self-nomination** is detected by email as well as by phone.
- **The privacy export** includes the email.
- **Account deletion** removes the email outright and frees the address.

## Consequences

- The MVP can run with **no SMS provider** if every member uses email. Termii is only needed for people who choose phone sign-in or phone invitations, so those options could be hidden later if SMS stays off.
- An email sign-in and a phone sign-in are **separate accounts**; they aren't linked yet. The sign-in screen tells existing phone members to keep using their phone. Adding a second contact to an account is a follow-up.
- The "Phone verified" credibility indicator applies only to phone accounts. Whether to show "Email verified" is a product decision. An email address proves even less about who someone is than a phone number.
- **Brevo set-up** (ADR 0022) is now on the critical path:
  - verify the domain (SPF, DKIM, DMARC);
  - **turn off click and open tracking**;
  - record Brevo as a processor in the DPIA.

  Also check the plan's daily sending limit: Brevo's free plan allows about 300 emails a day, shared by codes, invitations and nudges.

- Inbox delivery matters as much as SMS delivery did. The code screen suggests checking the spam folder.
