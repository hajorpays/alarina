# 0053 — Circle members and chats, reporting people, Help, and a verified ID for every chat

- Status: Accepted (product owner, 2026-12-06)
- Refines: 0031/0032 (circles), 0036 (friend chats), 0038 (genotype), 0044 (companion check-ins),
  0046 (verified match chats), 0016 (reports), 0020 (support).

## Context

The product owner, testing as a member, asked for:
- coordinators to tell people asking to join apart from people asking for a pass;
- a verified ID before chatting **anyone**, not only matches;
- a member who has seen everyone in their circle to stop being offered it on Discover. Instead
  they should see all members on the circle's page, message any of them, and still browse the
  people they haven't answered;
- members of the same circle who chose to be shown to be able to text each other;
- reporting friends and anyone in your circle;
- a useful Help section that reaches the team, a way to complain to the companion, and a
  companion check-in about twice a week.

## Decision

**Verified ID for every chat.** `REQUIRE_ID_FOR_MESSAGING` now covers match, friend, circle and
check-in chats. Reading is unaffected; only sending needs an unexpired verified ID.

**The circle's member list.**
- `GET /circles/:id/people` is for active members of a circle where members browse. It lists
  members of the **opposite gender** who are shown there (the product owner's rule; both genders
  must be known). Never you, the coordinator, or anyone of your own gender.
- For each person it gives your own state with them: new, you said Interested, Not now,
  chatting, or matched. It never shows whether they liked you or passed on you.
- Blocks hide people both ways. The hidden genotype rule (0038) also applies, so members can
  never infer it.
- Interested is offered only for people you haven't answered who meet every hard rule.

**Browse and Discover.**
- Browse shows only people you haven't answered. People you've written to in a circle chat
  don't come round again.
- A circle you're a member of drops out of Discover's circle list once you've been all the way
  through it. Passes stay, because they run on a clock.

**Circle chats** (`ConversationKind.CIRCLE`):
- One chat per pair of members, opened by `POST /circles/:id/people/:userId/message`. An open
  match chat is reused if there is one.
- It needs both members to be shown in a circle they share, to be of opposite genders, no
  block, and no hidden rule between them. Anything else is a 404.
- When either member leaves, is removed or stops being shown, the chat moves to another circle
  the pair still share, or ends. It reopens if they share one again; a blocked chat never does.
- Same rules as friend chats: membership only, MESSAGING consent, a verified ID, report and block.

**Reporting people.**
- `POST /reports` also takes `userId` for someone you know here: an accepted friend, a fellow
  member, or a coordinator whose circle you're in (or a member of yours). Anyone else is a 404,
  so a report never confirms that someone uses the app.
- "Report and block" blocks the person, ends the friendship, hides every chat you share
  (check-ins about the pair included) and closes any introduction between you.

**Join and pass requests** are shown in separate tabs, "To join" and "For a pass", each with its
own count.

**Help** (`help_requests`, `help_messages`):
- A member writes to the Alárinà team under a topic, from Help or by telling their companion
  (`via: COMPANION`).
- The team replies in the same thread, as "Alárinà team", never by name.
- Text is cleaned, encrypted (AES-256-GCM) and limited:
  - at most 5 open requests and 10 new ones a day;
  - at most 30 messages per request a day.
- Support staff (`SUPPORT_AGENT`, `OPERATIONS_ADMIN`, `SUPER_ADMIN`) see the queue with the
  member's first name only, never contact details. Viewing, replying and closing are audited,
  and no one can handle their own request.
- A reply sends the usual generic nudge (`SUPPORT_REPLY`).
- Closed requests are deleted `HELP_RETENTION_DAYS` (default 180) after closing, and everything
  is deleted with the account.

**Companion care check-ins.**
- Twice a week (one day early in the week, one late, chosen per member) the companion asks how
  things are going.
- "All good" sends a text-free overall rating. "Something's up" opens a note to the team.
- It follows 0044's pacing: at most one check-in a day, never blocking, and it can be turned off.

## Consequences

- Members only ever see and message the opposite gender in their circle. Interested still
  follows every matching rule (age, intentions, deal-breakers and so on).
- Help is not a safety console. A report about a person still goes through Report, and staff
  are pointed to Safety Review.
- Not done:
  - attachments in Help;
  - help in the web app;
  - a staff SLA timer.
