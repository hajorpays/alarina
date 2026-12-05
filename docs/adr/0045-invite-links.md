# 0045. Invite a friend with a link you share yourself

Date: 2026-12-05 · Status: Accepted

## Context

Invite a Friend asked for the friend's email, and Alárinà sent the invitation itself. In Nigeria
people share things on WhatsApp, and you often don't know a friend's email. WhatsApp invitations
(ADR 0009) were tied to a phone number and accepted with a text-message code, so they were hidden
while SMS is off (ADR 0024).

## Decision

**A shared link is the default.** Invite a Friend asks for a first name and how you know them, plus
an optional note. It then gives you a private link to send on WhatsApp ("Send on WhatsApp" opens
WhatsApp with the message ready, and you pick the chat) or anywhere else.

- **No contact is stored.** The invitation has the new channel `LINK`. Alárinà sends nothing.
- **Accepting.** Whoever opens the link enters their own email, gets a code, and signs up with that
  email. The link then closes: it can be used once.
  - The nominator can't use their own link.
  - Every other invitation still sends its code only to the invited contact, and refuses an email
    the visitor supplies.
- **No hiding your name.** The link comes from your own phone, so "Don't tell them it was me" is
  available only for email.
- **Email is still there.** "Send by email instead" keeps the email invitation, including staying
  unnamed.

## Consequences

- **What a link gives up.** Duplicate and "don't contact me again" protections are keyed to a
  contact, so they don't apply to a link. Nobody is contacted by Alárinà, so there's no one to
  protect from repeat messages. The nominator's daily and monthly invite limits still apply.
- **Forwarding.** A forwarded link can be used by whoever opens it first. They still choose for
  themselves, with full consent. They see only what the nominator wrote to them.
- **Schema.** `LINK` is added to `InvitationChannel`.
