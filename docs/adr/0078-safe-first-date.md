# 0078: Safe First Date, with a friend as backup

- Status: Accepted (owner, 2026-12-29: the defaults below)
- Refines: 0036 (friend chats), 0052/0067 (chats), 0026 (push nudges), 0019 (quiet hours), 0065 (safety is always free)

## Context

Fear of meeting a stranger keeps many Nigerians, women most of all, off dating apps. MyAlárinà
already has the person who can help: the friend who brought you in, or your circle's coordinator.
Big apps point safety features at strangers or outside services; ours points at someone you know.
It should feel like a calm, two-tap habit before every first date, not an emergency tool.

## Decision

### The flow

1. **Plan a date** in a match or circle chat (never friend or check-in chats). Either person
   proposes a day, a time and a place. The place is typed (at most 80 characters, e.g. "Nok by
   Alara, VI"). There's never any GPS or live location, matching ADR 0057's "no location sharing".
2. **The plan is a card in the chat.** The other person answers **Sounds good** or **Change**,
   which sends a new card. A plan exists only once both have agreed. The card says plainly:
   *"Either of you can share this plan with one friend, for safety."* Agreeing to the plan is
   agreeing to that, so nobody is shared with a friend behind their back.
3. **Add a safety friend.** After agreeing, each person may pick **one** friend (a mutual friend,
   ADR 0056). The matchmaker who introduced you, and your circle's coordinator, are suggested
   first. Before sharing, a preview shows exactly what the friend will see.
4. **What the friend sees:** who shared the plan (name and photo), the date's first name and main
   photo, the day, the time and the place, and the check-in status. Never the chat, never the
   date's other photos or profile, never anything after the plan ends.
5. **The date is told, without being told who.** The other person sees *"Your plan is shared with
   a friend"* on the card, never which friend. Knowing someone knows is part of the safety.
6. **Home safe?** Three hours after the start time (`SAFE_DATE_CHECKIN_HOURS`), the app asks the
   person who shared: **I'm home safe** or **Still out (+1 hour)**, also as notification buttons.
   They can check in at any time from the card.
7. **The friend is nudged only if needed.** With no answer 45 minutes after the ask
   (`SAFE_DATE_GRACE_MINUTES`), the app asks once more. 15 minutes after that, the friend gets:
   *"Tolu hasn't checked in yet. Maybe send a message."* It opens a friend chat with the person
   (ADR 0036). One nudge, never repeated, and never anything about the date person.
8. **Home safe ends it.** The friend sees a quiet "Home safe" and the plan closes. **Something
   wasn't right** on the check-in screen opens Report (ADR 0016/0058) for the date, prefilled with
   nothing.
9. **Not an emergency service.** The check-in screen and the friend's view always show
   *"In danger? Call 112"* (Nigeria's emergency number), as a tap-to-call button. We never say
   or imply that MyAlárinà will send help.

### Rules

- **Safety ignores quiet hours** (ADR 0019): the ask and the friend's nudge are sent at any hour.
  Notifications stay discreet on the lock screen: *"How did tonight go? Tap to check in."*,
  *"Tolu shared plans with you"*, *"Tolu hasn't checked in yet"*. Never "date", a match's name or
  a place.
- **Blocks and endings.** If either person blocks the other, cancels the plan or the match ends
  before the date, the plan is cancelled and the friend sees "Plans changed". The details are then
  gone from their view at once. If it happens **during** the plan (after the start time), the
  check-in for whoever shared still runs: a block must never switch off someone's safety net.
- **Unfriending** the safety friend removes them from the plan.
- **One active plan per chat**, and at most 3 active plans per person, against misuse.
- **Free for everyone**, always (ADR 0065: safety is never paid).
- **Data and retention.** `date_plans` (chat, proposer, start time, place encrypted with the field
  key, status) and `date_plan_shares` (who shared, the friend, check-in, asks and nudge times).
  Everything is deleted **7 days after the plan ends** or at once when it's cancelled. A report
  keeps its own copy (ADR 0016). Staff see counts only. The funnel (ADR 0075) gets two
  content-free events: `date_planned` and `safe_check_in` (on time / late / nudged).

### The design: modern, crisp, one thing at a time

It follows the app's look (system light/dark, glass, flat coral, real photos, bare icons) and
`docs/motion.md` (tokens, 50 ms stagger, exits shorter than entrances, reduced motion respected).

**A. The plan sheet.** It opens from **Plan a date** in the chat's attachment menu and in the
••• glass menu. A glass sheet rises (`slow`) with a big two-word title, *Plan a* **date**, with
one coral word. Three generous rows, one per question, each one tap:
- **When:** pill chips (Today · Tomorrow · Sat · Pick), sliding selection (`fast`, no bounce);
- **Time:** the native wheel, inline;
- **Where:** a large single-line field, with the placeholder *"Somewhere public you both like"*.

Above the button, a **live preview of the card** updates as you type, so you see exactly what
they'll get. One full-width coral **Send plan** in thumb reach. While it sends, the button fills
as its own progress bar.

**B. The date card in the chat.** It's a ticket, not a bubble: full chat width, rounded 24 pt,
glass surface.
- Your photo and theirs overlap (`AvatarStack`) on the left.
- On the right, the day and time are the hero line in bold display type (*Sat 4 Jan · 7:00 pm*),
  with the place beneath and a bare pin icon.
- A small status pill: *Waiting* → *Confirmed* → *Home safe*.

The card arrives with follow-through: the card first, then its text 50 ms later. For the other
person, it carries **Sounds good** (coral) and **Change** (plain text). On confirm, the pill
changes with an ink wipe and a light success haptic. Once confirmed, one row appears under the
card, *Add a safety friend*, with a bare shield icon.

**C. Picking a safety friend.** It's a sheet: a search field that expands on tap
(`SearchExpand`), then the friends as photo rows (50 ms stagger, at most 8 animated). The
suggested friend sits at the top under *Suggested*. Tapping a row ticks it. The preview line
reads *"Ada sees Tolu, Sat 7:00 pm, Nok by Alara. Never your chat."* One button: **Share with
Ada**.

**D. The friend's view.** It opens from the notification. It's photo-led: the sharer's photo is
a full-bleed hero that fades into the page, with their name on glass. Below it, a three-step
timeline (*Planned · Out now · Home safe*); the current step pulses gently (`Pulse`), so it
never feels alarming. Then the date's first name and photo, small, with the time and place. At
the bottom, one coral **Message Tolu** button, and *In danger? Call 112* in small type.

**E. Home safe?** It's full screen and calm, with one question in huge display type,
*Home* **safe?** Then:
- **I'm home safe:** a full-width coral button. On tap, a sage tick draws itself, a success
  haptic plays, and the screen settles into *"Lovely. Ada knows you're home."*;
- **Still out (+1 hour):** a quiet secondary button;
- low on the screen, in small type, *Something wasn't right* and *Call 112*.

It never shows a countdown or alarm colours: a gentle nudge, not a siren.

**Copy** is encouraging and short throughout (no "Nobody…/No…" lines). The only longer line is the
consent sentence on the card.

## Consequences

- Push notifications need the sharer's and friend's push permission. Without it, the ask shows
  in the app and by email (ADR 0023), and the friend's nudge goes by email.
- Notification buttons need a small notification-category addition in the next iOS build. The
  rest ships over the air (`eas update`).
- App Review: a safety feature that names no emergency service and promises no rescue is low
  risk. The privacy label needs no change (place and time typed by people, already "Other User
  Content").
- Expected build: one migration, a `date-plans` module (plan, confirm, share, check-in, a sweep
  for asks and nudges in the existing maintenance queue), five screens and parts, e2e tests for
  consent, who can see what, blocks during a plan and retention.

## Owner decisions (2026-12-29)

1. **The date's photo for the friend:** first name and main photo.
2. **Check-in time:** 3 hours after the start.
3. **Circle chats:** included, as well as match chats.
