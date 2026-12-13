# 0056 — Friends first: you add someone as a friend, then to a circle

- Status: Accepted (product owner, 2026-12-08)
- Refines: 0032 (friends and Singles Circles), 0041 (circle links), 0045 (invite links), 0055 (friend set-ups).

## Context

Adding a friend and adding someone to a circle were mixed together. Add to circle had its own ways
to reach people who weren't on Alárinà: a private circle link that put whoever opened it straight
into the circle, "Set up their profile", and email invites. Invite a Friend was a third screen.
So someone could become a member without ever being the coordinator's friend, and the screens
for bringing people in from outside were spread across three places. The product owner wants one
order of things: **first you're friends, then a coordinator adds friends to a circle.**

## Decision

**Friends is the only way into the app.** Add a Friend has two tabs:
- **On Alárinà:** share your friend code, or enter a friend's. You're friends once you both agree (0032).
- **Not on it yet:**
  - **Send a private link.** A coordinator is asked "Invite them to a circle too?" and picks one of
    their circles or *Just as a friend*. Opening a circle link makes the person the coordinator's
    friend, and the circle invite then waits for their own yes. It no longer joins them on opening
    (refines 0041). *Just as a friend* shares the friend-code link.
  - **Set up their profile** (coordinators only, 0055). The circle that shows the profile is
    picked at the end, just before sending.
  - **Invite by email instead** (0045's email invitation).

**A circle is filled only from your friends.** Add to Circle lists your friends and nothing else,
with a *New friend* button that opens Add a Friend. The API already refused to let a coordinator
add someone who isn't their friend; that stays.

**Every member is the coordinator's friend.** Saying yes to a coordinator's invite makes the two
friends however the invite reached you: added from friends, a link, an email invite or a set-up.
A coordinator letting someone in from a request also makes them friends. That covers a member's
suggestion they said yes to, and a "can I join?" request. They already chose to join that
person's circle, so no separate friend request is sent.

**Members suggest; the coordinator decides.** A member suggests one of their own friends. The
friend says yes, then the coordinator decides. Letting them in makes them the coordinator's friend
too. A member's link makes the opener that member's friend, then follows the same steps.

## Consequences

- **The order is always the same.** Someone becomes a friend before they can be added, and every
  circle member can be found in the coordinator's friends list.
- **A link now takes one more tap.** A coordinator's circle link no longer joins someone on
  opening: they say yes on the circle's page or in their Circles inbox. This matches every other
  invite, where the person always says yes first.
- **Removing a friend.** Removing a friend doesn't take them out of a circle (0032 unchanged).
  Only new members must come in as friends.
- **No schema change.** `befriend()` (friends service) records an accepted friendship in the same
  transaction as the yes or the approval.
