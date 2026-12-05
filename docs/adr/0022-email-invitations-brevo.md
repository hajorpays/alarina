# ADR 0022 — Email invitations through Brevo

**Status:** Accepted · **Date:** 2026-11-11 · Amends ADR 0008 (email provider) and ADR 0012 (invitation channels) · **Acceptance amended by ADR 0023**

## Context

The product owner wants nominators to be able to invite friends **by email** during the MVP, with **Brevo** as the email provider. Until now an invitation could only reach someone by phone: a WhatsApp link the nominator sends, or an SMS the platform sends. Acceptance always sent a sign-in code to the phone number the nominator entered. That stops someone who has the WhatsApp link (such as the nominator) from accepting as their friend.

An email nomination has no phone number. So the product owner chose this acceptance model: **email only, then the nominee's own phone.**

## Decisions

### Channel and contact

- `InvitationChannel` gains `EMAIL` (additive migration `20261111100000_email_invitations`).
- For `EMAIL`, the nominator gives an email address instead of a phone number.
  - The address is trimmed and lower-cased (`normalizeEmail`) before it is used.
  - It is stored encrypted in `nominations.contact_encrypted`.
  - It is keyed by HMAC in `contact_hash`, as phones are.
- Because the hash is keyed on the lower-cased address, these work the same as for phones:
  - duplicate checks;
  - the per-contact cap;
  - the decline cooldown;
  - "don't send me invitations again".

  "Tolu@Example.com" and "tolu@example.com" count as the same person.

- Self-nomination by email isn't detected, because accounts don't hold an email address.

### Delivery

- Delivery follows the SMS pattern:
  - The nominator never sees the link, unlike WhatsApp.
  - Creating the nomination queues an `invitation-email` job inside the same transaction. If Redis is down, nothing is created.
  - The raw token is generated only at send time and only its hash is stored.
  - Delivery is idempotent through `sendCount`.
  - A provider failure throws, so BullMQ retries with backoff and nothing is marked as sent.
  - A job never sends on a different channel than the invitation's own.
- The email is discreet. Inbox previews are as visible as a lock screen, so:
  - the subject is "{Nominator} sent you a private invitation";
  - the opening line never mentions dating, matches or relationships.

  It has a plain-text and an HTML part. It explains that the link is personal, how long it lasts, and how to decline or opt out.

### Acceptance (superseded by ADR 0023)

> Email invitations are now accepted with a code emailed to the invited address. No phone is needed. The text below records the original decision.

- The visitor enters **their own** Nigerian mobile number and verifies it with the usual sign-in code. That number becomes their account, as for any member.
- Why this is safe: the link reached only the nominee's inbox, so holding it shows they control that inbox. With WhatsApp invitations this isn't true, because the nominator holds the link.
- Phone invitations are unchanged: the code still goes only to the number the nominator entered.
- `POST /invitations/accept/code` and `POST /invitations/accept` take an optional `phone`, used only for email invitations.
- `InvitationView` gains:
  - `contactKind` (`PHONE` or `EMAIL`);
  - `emailMasked` (e.g. `to•••@example.com`).

  `phoneMasked` is null for email invitations.

- Sending codes is still limited by the existing per-phone OTP limits and the per-IP throttle on this endpoint (10 a minute).

### Provider

- There is a replaceable `EmailProvider` interface with two implementations.
  - **`MockEmailProvider`** (development and test only):
    - holds emails in memory and sends nothing;
    - is readable at `GET /api/v1/dev/email-outbox`, text part only;
    - is refused at start-up in staging and production.
  - **`BrevoEmailProvider`**:
    - posts to Brevo's transactional API (`POST https://api.brevo.com/v3/smtp/email`) with a 10-second timeout;
    - throws on any non-2xx response;
    - logs only the HTTP status, never the recipient, subject, body or key.
- Configuration:

  | Variable             | Purpose                                                 |
  | -------------------- | ------------------------------------------------------- |
  | `EMAIL_PROVIDER`     | `mock` (default) or `brevo`                             |
  | `BREVO_API_KEY`      | Brevo API v3 key (secret store only, never committed)   |
  | `EMAIL_FROM_ADDRESS` | Sender on a domain verified in Brevo (SPF, DKIM, DMARC) |
  | `EMAIL_FROM_NAME`    | Display name, default `Alárinà`                         |

  `EMAIL_PROVIDER=brevo` without the key and sender address fails at start-up.

- This replaces Resend as the email provider in ADR 0008. SMS (Termii) and identity checks (Smile ID) are unchanged.

## Required Brevo set-up (before real use)

1. **Verify the sending domain** in Brevo and publish its SPF, DKIM and DMARC records.
2. **Turn off click tracking and open tracking** for transactional email.
   - With click tracking on, Brevo rewrites links through its own redirect, so invitation tokens would pass through and be logged by Brevo.
   - The open-tracking pixel tells a third party when someone read a private invitation.
3. Add Brevo to the vendor register and the DPIA as a processor of nominee email addresses. Record:
   - that the data is hosted in the EU;
   - the cross-border transfer safeguards (NDPA 2023);
   - Brevo's retention of message logs.
4. Store the API key in the secret manager and give it the narrowest scope (transactional email only).

## Consequences

- _(Superseded by ADR 0023: email invitations now accept with an emailed code and accounts can sign in by email, so SMS is optional.)_ **SMS is still needed.** Every account signs in with an SMS code, including email nominees, so Termii (or another SMS provider) must be configured before launch.
- Nominee email addresses are covered by the existing retention rules. The contact is cleared 30 days after a decline, expiry or acceptance, and the nomination is deleted after 180 days. The privacy export shows them masked.
- The nominator's view is unchanged: "Sent", then "Responded", and never which choice was made. Their invitations list shows "by email".
