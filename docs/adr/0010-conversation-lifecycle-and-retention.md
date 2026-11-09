# ADR 0010 — Conversation lifecycle, retention and text-only messaging

**Status:** Accepted · **Date:** 2026-11-09

| Event                     | Effect                                                                                                |
| ------------------------- | ----------------------------------------------------------------------------------------------------- |
| Block                     | Conversation closes immediately for both; both see "This conversation is no longer available."        |
| Withdraw from matchmaking | Stops new candidates/introductions; existing conversations remain; one-tap "close all conversations". |
| Account deletion          | The deleting user's messages are deleted; the counterpart sees "This conversation has ended."         |
| Reported content          | Retained 12 months for safety investigation, then deleted (unless a documented legal hold applies).   |

- **MVP messaging is text-only.** Image sharing is deferred to reduce intimate-image abuse risk and moderation cost.
- No end-to-end encryption claim. Messages are encrypted in transit (TLS) and at rest (database/storage encryption).
- Admin access to message content is exceptional: it requires a documented lawful purpose and SAFETY_REVIEWER/SUPER_ADMIN authorisation, and is audit-logged.
- **Monetisation:** free during the pilot; a payment provider interface is reserved but not built.
