# ADR 0017 — Real-time signals, presence and typing (WebSockets)

**Status:** Accepted · **Date:** 2026-11-10 · Refines ADR 0016 (which used polling)

## Context

ADR 0016 delivered messages by polling every 15 seconds. The product owner chose WebSockets for instant delivery and asked for typing indicators and online presence. They confirmed that people seeing each other online is acceptable for the product.

The risks are specific to long-lived connections:

- the browser handshake bypasses our CSRF header check;
- a blocked, suspended or deleted person could keep a live connection;
- presence and typing reveal activity;
- several API instances must share signals.

## Decisions

### Transport

- **Socket.IO** (`@nestjs/platform-socket.io`), at path `/api/v1/socket` on the API, with no trailing slash, so it works through the Next.js `/api` rewrite.
- WebSocket, with HTTP long-polling as the automatic fallback.
- An optional `NEXT_PUBLIC_REALTIME_ORIGIN` lets a deployment connect straight to the API.
- **Redis pub/sub adapter** (`@socket.io/redis-adapter`) when `REALTIME_REDIS_ADAPTER` is on. It defaults to on in staging and production, so signals and disconnects reach sockets on every instance.
- Multi-instance deployments need **sticky sessions** at the load balancer for the long-polling fallback.
- Messages are limited to 4 KB, the bundled client is not served, and the ping interval is 25 seconds.

### Signals only

The socket never carries message text, names, preview data or anything else from a conversation. Events:

| Direction | Event                  | Meaning                                                   |
| --------- | ---------------------- | --------------------------------------------------------- |
| → client  | `message:new`          | Fetch new messages for `conversationId`                   |
| → client  | `conversation:changed` | It opened, ended or became unavailable: fetch it          |
| → client  | `presence`             | The other person in `conversationId` is online or offline |
| ↔         | `typing`               | The other person is or isn't typing                       |
| → client  | `session:ended`        | Signed out or account unavailable; the socket closes      |

The client then fetches through the normal REST endpoints. Every access rule (membership, state, consent) therefore stays in one place, and a missed or late signal only delays the screen.

Signals are sent **after the transaction commits**:

- from `IntroductionsService` (approve, decline, withdraw, block, end all);
- from `ConversationsService.send`;
- from `SafetyReviewService.resolve`;
- from `PrivacyService.deleteAccount`.

Pages still re-fetch every 60 seconds while connected, and every 15 seconds while not, as a safety net.

### Authentication

- **Single-use connection ticket.** The client calls `POST /api/v1/realtime/ticket` through the normal session, CSRF and rate-limit checks, then connects with `auth.ticket`.
- The ticket is AES-256-GCM encrypted `{session id, expiry, nonce}`. It lives 30 seconds and can be redeemed once: Redis `SET NX` when the adapter is on, an in-process set otherwise.
- The socket never reads the session cookie, and the ticket contains neither the session token nor anything readable.
- **Origin allow-list:** a browser handshake from an origin outside `WEB_ORIGINS` is refused. Cross-site WebSocket hijacking needs a browser, and browsers always send `Origin`.
- On connect, the session is resolved with the same checks as REST (revoked, expired, idle, account status).

### Disconnects

Each socket joins `user:<id>` and `session:<id>` rooms. Sockets close on:

- **sign-out** of a device: that session's sockets;
- **sign-out everywhere**, or any `revokeAll`: all of the person's sockets;
- **suspension:** all of the subject's sockets, and the counterpart is sent `conversation:changed`;
- **account deletion:** all sockets, and counterparts are sent `conversation:changed`.

A **recheck every 60 seconds** re-resolves every local socket's session, as a backstop for expiry, idle timeout or any revocation path that did not signal.

A **block** doesn't disconnect anyone. It closes the conversation, and both people immediately receive `presence: offline`, `typing: false` and `conversation:changed`.

### Presence and typing

- **Shared only between the two members of an `OPEN` conversation whose accounts are `ACTIVE`.** Not before confirmation, not after it ends, never to matchmakers, facilitators, Trusted Circle members or admins.
- **Never stored:** no "last seen", no history, no analytics. Presence is "has Alárinà open right now", derived from live sockets.
- A person counts as online while any of their devices is connected. A second device doesn't announce again, and "offline" is sent only when the last one goes.
- **Typing:**
  - The server checks membership, open state, the other person being active, and the sender's MESSAGING consent on every signal.
  - Invalid or unauthorised signals are **dropped silently**, so the socket can't be used to probe which conversations exist.
  - Limited to one signal per conversation per second per socket. The client sends at most one every 2 seconds, and the indicator hides after 5 seconds without an update.
- People are told before they agree to messaging that the other person can see when they're online and typing.

### Hardening found along the way

Field decryption now **requires full 16-byte GCM authentication tags and 12-byte IVs**. Before, a truncated tag was accepted, which weakens integrity for every encrypted field. A forged-ticket test exposed this.

## Consequences

- One more long-lived surface to monitor (connection counts, disconnect reasons) in Phase 7.
- Native mobile apps can later use the same Socket.IO protocol with the same ticket flow.
- Deferred:
  - a per-person "hide when I'm online" setting (easy to add; not needed for the pilot by the product owner's choice);
  - push notifications for closed apps.

## Update (2026-11-29): read receipts

Chats now show WhatsApp-style ticks: one ✓ when a message is sent, and a blue ✓✓ once the other person has opened the chat.
- Read receipts work like presence and typing. Only the two people in the conversation can see them.
- They come from each member's existing `lastReadAt`; no new data is stored.
- A `conversation:read` signal tells the sender when the other person opens the chat. Like the other signals, it carries only the conversation id, never message text.
- The chat list shows the last message as a preview. It is decrypted only for the two members.
- The messaging consent text now mentions read ticks alongside online status and typing.
- A per-person "hide read receipts" setting is deferred, like the hide-online setting.
