# 0061 — Sister circles: two friends' circles browse each other for a week

Status: Accepted (product owner, 2026-12-11)

## Context

A small circle is soon browsed through and drops out of Discover (ADR 0053). Its members need
fresh people without anyone going public. A pass (ADRs 0031, 0049) lets one person browse a
circle. Coordinators also asked for a way to open a whole circle to a friend's whole circle.

## Decision

1. **Both coordinators agree.** A coordinator asks a friend's circle to be their sister circle.
   It starts only when that circle's coordinator says yes. A "Not now" is never shown: the one
   who asked keeps seeing "Waiting" until the ask lapses after 3 days.
2. **Friends only.** The two coordinators must be friends who haven't blocked each other.
   - The other circle must be one they can see: never private.
   - Both circles must be open, with at least two singles in each.
   - It stops working at once if they unfriend, either blocks the other, or a circle drops
     below two singles.
3. **One week, one at a time.** It runs for 7 days and either coordinator can end it.
   - A circle has at most one sister circle at a time, counting one running, one asked of it
     and one it asked for.
   - Circles already tied up don't appear in the list of circles to ask.
4. **Automatic, with a step out.** While it runs, each circle's active members browse the other
   circle in Discover, labelled "Sister circle".
   - They see only members shown to visitors who haven't stepped out (`circle_members.sister_opt_out`).
   - A member can step out with one switch in the circle's privacy settings. They are then
     neither shown to a sister circle nor browse one, and stay in their own circle as before.
   - Members are told when it starts, with the usual discreet notification text.
5. **Every rule still applies:** opposite gender and the other hard rules, the hidden genotype
   rule, blocks, intentions, the daily "Interested" cap and the review world (ADR 0060).
   "Interested" through a sister circle is a pass interest, recorded against that circle.
6. **Nothing more is revealed.** Coordinators see that the link is running and until when, never
   who browsed, who was interested or any "Not now". It adds no messaging: circle chats stay
   inside one circle (ADR 0053).

## Consequences

- Table `sister_circles` (PROPOSED, ACTIVE, DECLINED, WITHDRAWN, ENDED). Routes:
  - `GET /circles/mine/sister-options?circle=`
  - `POST /circles/mine/sister`
  - `POST /circles/mine/sister/:id/respond`
  - `DELETE /circles/mine/sister/:id`
- `MyCircleView.sister`, `MembershipView.inSisterCircles` and `.sister`, Discover pass kind
  `SISTER`.
- App: a "Sister circle" tile in the coordinator's tools and its screen, the step-out switch, and
  Discover labels.
- Tests: `sister-circles.e2e` covers starting only on yes, browsing both ways, visitors-only,
  stepping out, one at a time, friends only, the hidden "Not now", ending, and stopping when a
  circle drops below two singles. The stranger probe covers the new routes.
