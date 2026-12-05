# ADR 0024 — SMS switched off for the MVP

**Status:** Accepted · **Date:** 2026-11-11 · Builds on ADR 0023 (email-first)

## Context

After ADR 0023 made email the default, the product owner asked to **hide the SMS options for now**. Every SMS costs money, and Termii isn't set up.

WhatsApp invitations also depend on SMS: the nominee accepts them with a code texted to the nominated number. So hiding SMS means hiding WhatsApp invitations too.

## Decision

- `SMS_PROVIDER` now accepts `none`, which is also the default. `mock` is still the local outbox used by tests.
  - Staging and production may run with `none`.
  - They still refuse `mock`.
- **`GET /api/v1/auth/channels`** is public and returns `{ email: true, sms: false }`. The app reads it, and until it answers the app assumes email only, so SMS options never flash on screen.
  - **Sign-in:** the "Use a phone number instead" link is hidden.
  - **Nominate:** the WhatsApp and SMS choices are hidden. Email is the only way, and the hint explains it.
- The API refuses these paths with `422 SMS_UNAVAILABLE`, so a stale page or a direct call can't reach them:
  - a sign-in code to a phone, which also covers staff step-up for phone accounts;
  - creating a WhatsApp or SMS nomination;
  - resending a phone invitation.
- An update nudge for a **phone-only** account is closed as `FAILED / DELIVERY_FAILED` and nothing is sent. The update itself is still waiting in the app.
- The seed's fictional accounts now also have `example.com` emails, so local staff can sign in. `SEED_SUPER_ADMIN_EMAIL` overrides the admin's address.

## Consequences

- Existing phone-only accounts can't sign in while SMS is off. The pilot has none, but some local dev accounts do.
- To turn SMS back on, set `SMS_PROVIDER` to a real provider once Termii is added (ADR 0008). The options reappear with no code change.
- Invitations already sent by WhatsApp or SMS can't be accepted while SMS is off. The nominee sees the `SMS_UNAVAILABLE` message.
