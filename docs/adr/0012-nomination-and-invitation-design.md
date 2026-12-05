# ADR 0012 — Nomination and invitation design

**Status:** Accepted · **Date:** 2026-11-09 · Builds on ADR 0009

## Decisions

### Phone-only nominations for the pilot

Nominations take a phone number, not email. Accepting requires proving ownership of the nominated
number by OTP (ADR 0009), and every pilot participant signs in by phone. Email nominations can be
added later with an email-verification path.

### Two entities

- `nominations` — who nominated whom and why (nominee name, phone, message, relationship,
  acquaintance duration). Nominee data is **application-encrypted**, and the phone also has a keyed
  lookup hash used for limits and suppression.
- `invitations` — the token lifecycle for one nomination (1:1): status, token hash, expiry, sends,
  response. A nomination never creates a user or participant profile.

### Token-based recipient endpoints

Recipients are not signed in, so they act through the invitation token, sent in the **request body**
(never in an API URL, so it never reaches access logs):
`POST /invitations/view`, `POST /invitations/accept/code`, `POST /invitations/accept`,
`POST /invitations/decline`. This replaces the `:id`-based routes sketched in CLAUDE.md §9, which
would require the recipient to be authenticated.

### Delivery channels

- `WHATSAPP_LINK` (default): the API returns the link once (only the token's hash is stored). The
  nominator shares it personally through a `wa.me` link with a discreet, pre-filled message.
- `SMS`: a background job generates (rotates) the token at send time and sends it. The raw token is
  **never stored in Redis** or shown to the nominator.
- A resend (one, at least 3 days after the first send) rotates the token, so the old link stops working.

### Refusals that do not leak

- Problems with the nominator's own data are explicit: self-nomination, an invitation already pending
  to that number, or the nominator's daily/monthly limit.
- Contact-level blocks (an opt-out, the 180-day cooldown after a decline, the 3-per-90-days cap across
  all matchmakers) all return **one generic message**: "We can't send an invitation to this number
  right now." Which rule applied, and whether the number has an account, is never disclosed.

### Acceptance and decline

- **Accept:** an OTP goes to the nominated number, then the standard sign-in/registration with consent
  runs, then the invitation is marked `ACCEPTED`, all in one transaction. The resulting account holds
  the MATCHMAKER role only; joining matchmaking is a separate Phase 3 choice.
- **Decline:** no sign-in required (no friction for people who want out). The option "Don't send me
  Alárinà invitations again" adds a permanent suppression and closes every pending invitation to that
  number.
- **Nominator view:** `SENT` → `RESPONDED` (accept and decline look the same) or `EXPIRED`/`WITHDRAWN`.
  It shows `JOINED` only if the nominee ticks "Let [name] know I joined" (default off).

### Retention of nominee data (people who never consented)

- 30 days after an invitation closes without acceptance (declined/expired/withdrawn): the nominee's
  name, phone ciphertext and message are **redacted**.
- 180 days after closing: the nomination row is deleted, because the cooldown window has passed.
- Accepted: the phone ciphertext is redacted 30 days after acceptance (the person now has their own
  account record); the name and relationship stay so the nominator's history makes sense.
- Suppressions keep only the keyed hash, permanently, since that is the point of an opt-out.

### Background jobs (BullMQ)

- Queue `notifications`: invitation SMS, retried 5 times with exponential backoff. Jobs are idempotent
  (they re-check the invitation state and send count before sending). After the final failure the job
  is copied to `dead-letter` with ids only, no personal data.
- Queue `maintenance`: runs every 15 minutes. It expires invitations, applies the redaction and deletion
  above, and purges OTP challenges older than 24 hours and sessions dead for more than 30 days.
- Expiry is **also enforced at read time**; jobs only tidy up state and never replace transactional checks.
- Workers run in the API process for the MVP (`RUN_WORKERS=true`), and can be moved to a separate
  process later without code changes.
