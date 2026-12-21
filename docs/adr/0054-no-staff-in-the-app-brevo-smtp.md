# 0054 — Staff don't use the phone app; email goes through Brevo's SMTP relay

- Status: Accepted (product owner, 2026-12-07)
- Refines: 0040 (staff accounts), 0022 (email through Brevo), 0050 (staff authenticator codes).

## Context

The product owner plans a separate admin dashboard as a web app. Until then, admin tools should
not exist in the phone app at all. They also asked for email to work the way AY Sync Labs' other
apps send it (Brevo's SMTP relay through nodemailer), from `myalarina@aysynclabs.com`.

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
  `myalarina@aysynclabs.com`.
- Addresses on reserved test domains (`example.com/.net/.org`, `.invalid`, `.test`, `.example`,
  `.localhost`) are refused as undeliverable without contacting Brevo. They could never receive
  mail and would only bounce.
- Automated tests always use the mock provider. The configuration refuses anything else when
  `NODE_ENV=test`.

## Consequences

- The admin dashboard is a future web app built on the existing `/admin/*` routes.
- Development data uses real addresses only for the accounts the product owner signs in as, and
  `…@seed.invalid` for seeded people who have no phone (the database requires a contact).

## Amendment (2026-12-14): Brevo's web API when SMTP is blocked

Railway's Hobby plan blocks outgoing SMTP (ports 25, 465, 587, 2525; checked from the staging
API, where only 443 connects), so staging could not reach the relay. The product owner chose to
stay on Hobby and send through Brevo's web API instead of upgrading.

- `EMAIL_PROVIDER=brevo-api` sends the same emails to `https://api.brevo.com/v3/smtp/email` with
  `BREVO_API_KEY` (Brevo › SMTP & API › API Keys). `EMAIL_PROVIDER=brevo` (SMTP) is unchanged, and
  switching back after a plan upgrade is one setting.
- Same contract: it throws on any failure so nothing is marked sent; reserved test domains are
  never sent; logs carry the HTTP status only (the error body can echo the address).
- The web API can't embed images by Content-ID, so the inline logo is left out (the wordmark
  stays and nothing loads from the web) unless `EMAIL_LOGO_URL` names a public https image, which
  the reader's mail app then loads.

> 2026-12-21: the sender is now `myalarina@aysynclabs.com` (was `alarina@aysynclabs.com`); the domain's SPF includes `spf.brevo.com`, and it is registered with Apple's private email relay.
