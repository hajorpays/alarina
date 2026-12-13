# 0048. Only singles take part; anyone else is a recommender. Join and visit on each circle card

Date: 2026-12-05 · Status: Accepted

## Context

The product owner wants married, engaged and partnered people on Alárinà only to help their
friends. They must never browse, be browsed, be liked or be matched, and nobody should see them
anywhere a single would be seen. Until now the setup goal ("Find someone", "Help my friends",
"Both") was kept only on the phone, "Both" let anyone date, and nothing stopped a married person
choosing "Join matchmaking" later.

Separately, a friend who runs several circles (ADR 0033) showed only one, with a single "Ask to
join" button for the whole page.

## Decision

**Relationship status, asked at sign-up and enforced by the API.**

- `users.relationship_status`: `SINGLE`, `IN_RELATIONSHIP`, `ENGAGED` or `MARRIED`, the person's
  own answer. Never shown to anyone, never inferred, and not written to the audit log (only whether
  it made the account recommender-only).
- Set with `PUT /participants/me/relationship-status`, or with `relationshipStatus` on
  `POST /participants/me/start`. `ParticipantView` returns it with `recommenderOnly`.
- Starting or activating matchmaking needs `SINGLE`: no answer is 409
  `RELATIONSHIP_STATUS_NEEDED`; anything else is 403 `RECOMMENDER_ONLY`. Everything a single does
  (Discover, likes, circle membership, visits, passes, Spotlights, introductions, match chats)
  already needs an active participant, so a recommender can't reach any of it.
- Saying you're not single while taking part leaves matchmaking exactly like "Step back": profile
  data and photos go, circles, passes and pending introductions end, and nobody is told why. The
  app asks first. Saying "Single" later lets them start again.
- Recommenders keep everything for helping friends: friends, their own circles, Match two
  members, asks and nominations.

**The app.** The guided setup takes "Find someone for me" or "Both" as the answer (it saves SINGLE
and doesn't ask again, 2026-12-08); only "Help my friends find love" asks for a status, since a
matchmaker may be single or not. A status other than single moves to the short helper path and
hides the dating goals. Discover shows "Help your friends find love"
instead of the dating setup. You shows the status (private) and lets it change. The web join page
needs an "I'm single" confirmation and explains the rule to recommenders.

**Circle cards.** A friend's page shows every circle they run that you can see (ones you're part
of first, then ones not set to private), each with its own status and, for a single who isn't in
it, **Ask to join** and **Visit** (a 24-hour pass, or an ask the coordinator decides; "Not now"
is never shown). Find a circle puts the same two actions on each card. Recommenders see neither.
`FriendView` gains `circles` and `canJoin`; `circle` stays as the first one.

## Consequences

- Migration `20261212090000_relationship_status` adds the enum and two nullable columns. Existing
  members with no answer keep taking part until they set one; the setup asks anyone who hasn't.
- A married coordinator set up through the app has no photo for friends (photos belong to a
  participant profile). The seed's married coordinators keep theirs.
