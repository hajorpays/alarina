# 0071 — Bring a friend for more Interested, with the message written for you

Status: Accepted (product owner, 2026-12-21: "yes build it": +5 Interested for each person, earned
when the friend adds their photo, at most 4 friends a week).

## Context

The owner wants members to have a real reason to share MyAlárinà, offered at natural moments, and
sharing to take one tap: no code to copy, no message to write. ADR 0066's reward is Plus time,
which only means something while the paywall is on, and Plus is hidden in the phone builds for now.
The free daily limit of 10 Interested (ADR 0065 §1) is a limit members already feel.

## Decision

1. **The reward is extra Interested, for both.** When a friend joins with your link and has added
   their main photo (ADR 0069), you both get `INVITE_BONUS_INTERESTS` (5) extra Interested. It is
   earned on the photo, not when a message is sent. Who brought whom is ADR 0066's rule: the earliest
   friend made within 48 hours of joining, who joined before them. The friend always gets theirs;
   whoever brought them, at most `INVITE_BONUS_FRIENDS_PER_WEEK` (4) friends in any 7 days. Staff,
   hosted profiles and the review world never count. `INVITE_BONUS_INTERESTS=0` turns it off.
2. **A bank, not a one-day boost.** Extra Interested are kept (`users.bonus_interests`) and spent only
   after the day's own run out, one at a time, inside the sender's locked transaction. Discover's
   "Interested left" includes them. Each reward is one `invite_bonuses` row with a unique ref, so a
   reward is never given twice. It is given by the maintenance job (every 15 minutes), as soon as it
   is earned: you already know who you invited, so the timing reveals nothing.
3. **Out of Interested, the invite comes first.** Trying to send Interested past the limit opens
   "Bring a friend in" instead of a payment offer (Plus is offered there only while the paywall is
   on), and the line under the buttons reads "Out of Interested · Invite a friend for 5 more".
   Waiting until tomorrow is always offered: inviting is never required.
4. **One tap, written for the moment.** The phone's share sheet opens (WhatsApp, iMessage, anything)
   with a message and your own friend link (ADR 0070), which survives sign-up. The member sees the
   message first and can change it before sending. No contacts are read. Messages are honest:
   "I just matched with someone" only right after a real match, and a message never names, shows or
   hints at who. The reward line appears only while the bonus is on.
5. **Natural moments only:** out of Interested; "It's a match" ("Tell a friend"); the companion a week
   after setup, once (`INVITE_MILESTONE`); recommenders, at most monthly, a matchmaker friend
   (`INVITE_MATCHMAKER`, no reward line: they don't use Interested); You › Invite Friends; and the
   word for the day, which carries the link when shared as text. A circle with one single already
   asks for a friend ("Just you so far").
6. Rewards are never money and vouching earns nothing (ADR 0064, 0066). ADR 0066's Plus days stay
   as they are, for when the paywall is on.

## Consequences

- One table, one column, one service (`InviteBonusService`), and `GET /invite` (the offer, what you
  have banked, this week's count).
- Self-referral with a second address is possible (an email alias makes a new account), but each
  needs its own face photo, the reward is small and the weekly cap limits it.
- A friend who installs from the App Store before opening the link loses it and must tap it again
  after installing; a paid deferred-link service would fix that and isn't added yet. On Android the
  install referrer carries it, and on the web it is kept through sign-up.
- Also fixed while here: the companion no longer asks married, engaged or partnered people (who are
  recommenders only, ADR 0048) to "finish setting up so friends can bring you in".
