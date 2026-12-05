# 0044. Asks are specific; the companion checks in

Date: 2026-12-04 · Status: Accepted

## Context

"Ask a recommender" sent a friend's details to a circle's coordinator, but it never said what was
being asked for. The product owner wanted every ask to be one specific thing. They also wanted to
ask about several people at once, and to have the companion (ADR 0039) check in on members now
and then.

## Decision

**Every ask is one of three things.** The asker picks the ask first. The coordinator sees it
plainly, with the circle it's about.

| Ask | What the coordinator can do | What happens |
| --- | --- | --- |
| **Find a match** (`MATCH`) | Suggest one of their members, pass it on, or say no one comes to mind | An anonymous introduction, as before |
| **A pass to browse** (`PASS`) | Give a 24-hour pass, or Not now | A visitor pass (ADR 0033): they see only members who chose to be shown to visitors, and only those who fit them on every rule |
| **Invite to join** (`JOIN`) | Invite them, or Not now | An invitation vouched "through a friend". The person says yes or no themselves, and singles only can accept |

**Rules for asks:**

- Suggest and Pass it on work only for match asks. Grant works only for pass and join asks.
- Nothing happens if the person is already in the circle, already holds a pass, said no to the
  circle recently, or if either side has blocked the other. The coordinator isn't told which.
- The asker sees "Pass given" or "Invited" once the coordinator says yes. They never see whether
  the person used the pass or accepted the invitation, and never see a "Not now".

**Up to three people per ask.** `POST /network-referrals/ask` takes 1–3 people (members of your
circle, or friends who made you a trusted matchmaker), one ask and one circle.

- Anyone already asked about at that circle is skipped, and the result counts them.
- Each person counts towards the daily suggestion limit.
- The coordinator still sees only an anonymous preview of each person.

**Companion check-ins.** Now and then, Obi or Phebe peeks up from the bottom of the screen with one
short message. It never blocks the screen and leaves on its own after about 14 seconds.

- **Only when there's something real to say.** All of it comes from the server
  (`GET /companion/check-in`), most timely first:
  1. Someone joined a circle you run in the last 3 days. You let them in, so it gives their first
     name and a link to Match Two Members.
  2. People said Interested in you.
  3. **How a recent match went.** This shows 3 to 14 days after a match, once per match. Tapping
     "Went well", "It was okay" or "Not for me" sends a rating on introductions (the text-free
     feedback of ADR 0020). It never names the person.
  4. Someone new joined a circle you're in. This gives a count only, after every hard rule.
  5. New people in a friend's circle you're not in.
  6. Setup to finish.
  7. Adding a friend, or finding a circle.
- **No small talk.** "How have you been finding Alárinà?" and "Met anyone yet?" were dropped. A
  question that leads nowhere feels hollow, and asking a single person whether they've met anyone
  can sting (CLAUDE.md §3.5).
- **The word for the day is only the word** (ADR 0039). It no longer carries a suggestion
  or asks about setup. Those come only as check-ins.
- **Pacing:**
  - at most one check-in a day;
  - each message shows once per device;
  - nothing shows in the first 9 seconds after the app opens;
  - nothing shows on sign-up, setup, link or chat screens.
- **Turning it off:** from the bubble's menu, or "Companion check-ins" in You.
- **Animation:** a short slide up and a small wave, with no bounce. It fades instead when the
  phone's reduce-motion setting is on.
- **The companion stays the opposite gender to the member** (ADR 0039), as the product owner
  confirmed on 2026-12-05. During setup, Alárinà itself asks the first questions (shown as an "A",
  not a mascot) until the member has given their gender. Obi or Phebe takes over from "I'm …".

## Consequences

- **Schema:** a `ReferralAsk` enum, and `ask` and `circle_id` on `network_referrals`. Older
  referrals default to `MATCH`.
- **Who can be asked about:** nominees can't be the subject of an ask, because a subject must
  already be on the app (as before).
