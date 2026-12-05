# 0043. Match Two Members uses joined members only; matchmakers can check in on past matches

Date: 2026-12-04 · Status: Accepted

## Context

Match Two Members let a coordinator pair a circle member with someone they had only invited (a
nominee), and the pair then waited quietly until the nominee joined (CLAUDE.md §6.10 A). The product
owner found this confusing and wrong: a match should only ever be between two people already in
the circle. Separately, matchmakers had no way to follow up on a match they had made.

## Decision

**Joined members only.**

- Match Two Members lists only members who have joined the coordinator's circle. People the
  coordinator invited are shown below them, greyed out with an "Invited" label, and can't be picked.
  Trust grants are not listed on this screen.
- The API refuses any suggestion that includes a nominee (`422 NOT_JOINED`). It does so whatever
  the invitation's status, so the answer never shows whether the person joined.
- This supersedes the "nominate B and C as contacts" path of CLAUDE.md §6.10 A for direct
  introductions. Ask a recommender still lists nominees.

**"Can I check in?"**

- Once a match the coordinator started has run its course (it shows as "closed"), they can tap it
  under Your matches. This opens a **group chat** holding only the matchmaker and the message
  "Can I check in?".
- **Who gets asked.** Each of the two people is asked privately ("Ade would like to check in on you
  and Dayo"), but only if they were actually introduced (both said yes), both accounts are active,
  and nobody involved has blocked anyone.
- **What the matchmaker sees.** Otherwise nobody is asked, and the chat looks exactly the same to
  the matchmaker. Until someone says yes, the matchmaker can't tell a match from a non-match.
- **Saying yes.** Yes adds that person to the chat. It is their consent to the matchmaker learning
  that they were introduced.
- **Not now.** "Not now" is never shown to anyone, and the request can't be answered again.
- **Closing and limits.** If nobody says yes within **24 hours**, the chat closes with "Nobody
  replied, so this check-in closed." A matchmaker can ask again on the same match after
  **7 days**.
- **Ending a check-in.**
  - Any member can leave. Leaving asks first.
  - If the matchmaker leaves, or nobody else is left, the chat ends for everyone.
  - A block between the two people ends it. A pair simply ending their own chat does not, because
    closing the check-in would tell the matchmaker that it ended.
- **Messages.** Text only, under the same messaging consent, limits and encryption as other chats
  (ADR 0010). Group chats show who sent each message, and show no read ticks, typing or presence.
- **Nudges.** Out-of-app nudges use a new `CHECK_IN_REQUEST` kind, under the "messages" switch,
  with the same generic text.

## Consequences

- **Schema.**
  - A new `CHECK_IN` conversation kind, with `check_in_proposal_id` and `expires_at` on
    conversations.
  - A `check_in_invites` table.
  - New close reasons `NO_REPLY` and `LEFT`.
  - The conversation-kind check constraint is extended.
  - A maintenance sweep marks expired check-ins as closed. They already read as ended before the
    sweep runs.
- **Reporting.** Check-in chats can't be reported from inside the chat yet. People can leave, and
  can still report or block through the match or the friendship.
