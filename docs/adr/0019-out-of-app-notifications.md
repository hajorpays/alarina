# ADR 0019 — Out-of-app notifications (discreet SMS nudges)

**Status:** Accepted · **Date:** 2026-11-10 · Completes the notification items deferred in ADRs 0014, 0015 and 0016

## Context

Until now, members only learned about an introduction, an approval, a message or a verification result by opening the app. A pilot can't work like that.

CLAUDE.md §6.12 requires:

- discreet wording;
- lock-screen text that never reveals dating status, match details or private relationship information;
- provider abstractions.

The risks are being outed by a phone screen, spamming people, and claiming delivery that didn't happen.

## Decisions

### Channel and wording

- **SMS only for the pilot.**
  - Every member has a verified phone, because sign-in is by OTP.
  - Superseded by ADR 0023: members with an email get the same generic nudge by email (Brevo); SMS is used only for phone-only accounts.
  - Web push comes later, under the same model.
- **One fixed text for every nudge:** `Alárinà: you have an update. See it at <site>/home`.
  - It never contains names, counts, "match", "introduction", "message from" or any detail. A lock screen, a shared phone or a relative learns only that the person has an Alárinà account, and the sender ID reveals that anyway.
  - Details appear only after signing in.
  - Unit tests forbid dating words and check that the text fits one SMS segment.
- The privacy page shows members that exact text.

### What triggers a nudge

| Kind                     | Who                                                         | When                                                                              | Still relevant at send time if                                                                    |
| ------------------------ | ----------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `INTRODUCTION_WAITING`   | both people                                                 | a proposal starts awaiting answers (platform discovery or activation)             | their answer is still pending and the proposal is open                                            |
| `INTRODUCTION_CONFIRMED` | the person who said yes **first** (the other is in the app) | both approved                                                                     | still confirmed                                                                                   |
| `NEW_MESSAGE`            | the other member                                            | a message is sent                                                                 | unread messages remain, the conversation is open, and they have **no live connection** (ADR 0017) |
| `VERIFICATION_UPDATE`    | the person checked                                          | the provider or a reviewer settles it as VERIFIED or FAILED (not REQUIRES_REVIEW) | still settled                                                                                     |
| `RECOMMENDATION_WAITING` | the participant                                             | a friend submits a recommendation                                                 | still pending                                                                                     |
| `HELP_REQUESTED`         | the trusted matchmaker                                      | a participant asks for help                                                       | still being explored                                                                              |

Not nudged:

- declines, expiries and withdrawals. A neutral "nothing came of it" text would still hint at rejection (§3.3), so members see these in the app;
- anything to non-members. Invitations keep their own flow (ADR 0009/0012);
- marketing, which stays under the separate `MARKETING_COMMUNICATIONS` consent.

### Transactional outbox

- `NotificationsService.record(tx, …)` writes a `notifications` row **in the same transaction as the event**. A rollback leaves no nudge, and a Redis outage loses none.
  - A row holds only user id, kind, reference id, status and times. No names or content.
  - A pending row for the same person, kind and reference is not duplicated, so a burst of messages makes one row.
- A BullMQ scheduler runs `sweep()` every minute, on a dedicated `outbox` queue. Workers from an older release never listen to that queue, so a rolling deploy cannot fail sweeps as unknown jobs (found when a running older instance took and failed them in a live check).
  - It claims due rows with `UPDATE … FOR UPDATE SKIP LOCKED` and a 2-minute lease, so several instances never send the same nudge twice.
  - For each row, it re-checks in this order:
    1. the account is active and the phone verified, otherwise `ACCOUNT_UNAVAILABLE`;
    2. the member's choice for that category, otherwise `OPTED_OUT`;
    3. relevance, otherwise `NOT_RELEVANT`;
    4. whether they used the app since the event (session activity; not used for messages), otherwise `SEEN`;
    5. whether a nudge was already sent after this event, which makes this one `COALESCED`. Every text is identical, so one covers all.
  - It then applies timing, deferring the row rather than dropping it:
    - quiet hours, 22:00–07:00 Lagos (UTC+1), on by default and switchable off;
    - at most one text per 120 minutes;
    - at most 3 per Lagos day.
  - Then it sends.
- **Delays:**
  - other nudges wait 5 minutes, so near-simultaneous events become one text;
  - message nudges wait 10 minutes, so a conversation happening live sends nothing.
- **Failures:** the provider must throw on failure (ADR 0008). A failed send is retried with exponential backoff (2, 4, 8… minutes), up to `NOTIFY_MAX_ATTEMPTS`. After that the row is closed as `FAILED` / `DELIVERY_FAILED`, never marked sent.
- **Metrics:** `alarina_notifications_total{kind,outcome}`.
- **Settings:** every limit and delay is a `NOTIFY_*` setting (`.env.example`).

### Member choices

- `GET/PUT /api/v1/notifications/preferences` controls three categories (introductions, messages, account) plus quiet hours.
- No row means the defaults: all on, quiet hours on.
- These are service messages under the contract, not marketing, so they are on by default and each category can be turned off. Sign-in OTPs are not affected.

### Retention and rights

- Closed rows are purged after `NOTIFY_RETENTION_DAYS` (90). Pending rows stay until they close.
- Account deletion removes all rows and choices.
- The data export includes choices and history: kind, status, outcome and times.

## Consequences

- **No SMS reaches anyone until the Termii adapter is configured.** Staging refuses the mock (ADR 0008). The whole pipeline is tested against the mock provider.
- Up to about 1 minute of extra latency on top of the intentional delays. That is acceptable for a nudge.
- The "seen" check relies on session activity, recorded at most every 5 minutes, so it is best-effort. At worst, someone active in the app gets one unnecessary text, within the same caps.
- SMS costs money per text. The spacing and daily cap bound the cost per member at 3 texts a day. Watch `alarina_notifications_total{outcome="SENT"}`.
- Web push or email later means adding a channel inside `process()` and a per-channel choice, with the same outbox and checks.
