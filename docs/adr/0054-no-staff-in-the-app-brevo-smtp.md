# 0054 — Staff don't use the phone app; email goes through Brevo's SMTP relay

- Status: Accepted (product owner, 2026-12-07)
- Refines: 0040 (staff accounts), 0022 (email through Brevo), 0050 (staff authenticator codes).

## Context

The product owner plans a separate admin dashboard as a web app. Until then, admin tools should
not exist in the phone app at all. They also asked for email to work the way AY Sync Labs' other
apps send it (Brevo's SMTP relay through nodemailer), from `alarina@aysynclabs.com`.

## Decision

**No staff in the phone app.**
- The app has no staff screens, no Staff Tools stack and no authenticator gate.
- The API enforces it. A session that holds any admin role, used from the native app (Bearer
  token with the native client header), is ended on its first request and refused with `403
  STAFF_NOT_IN_APP`. The app also refuses at sign-in, so a staff account goes no further than the
  sign-in screen, which shows "Staff accounts sign in on the admin dashboard, not the app."
- Staff routes (`/admin/*`) are unchanged and still need the authenticator code (0050). The web
  app's staff pages keep working until the separate dashboard replaces them.
- 0040 still holds: a staff account can't use member routes anywhere. Staff who are single use a
  separate member account.

**Email over SMTP.**
- `BrevoSmtpEmailProvider` replaces the HTTP API provider: nodemailer to `smtp-relay.brevo.com:587`
  with STARTTLS required, pooled connections and timeouts.
- `SMTP_USER`/`SMTP_PASS` (Brevo's SMTP login) replace `BREVO_API_KEY`. The sender is
  `alarina@aysynclabs.com`.
- Addresses on reserved test domains (`example.com/.net/.org`, `.invalid`, `.test`, `.example`,
  `.localhost`) are refused as undeliverable without contacting Brevo. They could never receive
  mail and would only bounce.
- Automated tests always use the mock provider. The configuration refuses anything else when
  `NODE_ENV=test`.

## Consequences

- The admin dashboard is a future web app built on the existing `/admin/*` routes.
- Development data uses real addresses only for the accounts the product owner signs in as, and
  `…@seed.invalid` for seeded people who have no phone (the database requires a contact).
