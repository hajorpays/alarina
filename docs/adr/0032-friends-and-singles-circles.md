# 0032. Friends and Singles Circles

- Status: Accepted (built)
- Date: 2026-11-30
- Refines: [0031](0031-circles.md). Where they conflict, this ADR wins.

## Context

In ADR 0031 anyone could apply to join a circle, "friends" were inferred from circles, and members
needed a pass even to see their own circle. The product owner asked for a clearer model: friends
and circles are different things, nobody joins a group of strangers, and trust travels through
people.

## Decision

**Friends are people you know. Singles Circles are where people meet.**

### Friends
- A friendship is mutual: both people agreed. It is stored once per pair (`friendships`).
- You become friends by:
  1. Inviting someone who then joins and chooses to let you know (`letNominatorKnow`).
  2. Entering someone's private **friend code**, which they then accept. If both ask, you're friends.
- There is no search. A code is only shared on purpose; it can be replaced at any time.
- Declining, removing, or a block are silent. A blocked pair's code reads like a wrong code.
- Anyone can have friends, whether they are single, married or a matchmaker.
- Friends see who you are, not what you're looking for in love.
- Existing coordinator–member pairs from 0031 were carried over as friendships.

### Singles Circles
- A Singles Circle is a group of single people looked after by one **coordinator**.
- Only singles can be members: accepting needs an active matchmaking profile. Married or attached
  people can be friends, recommenders and coordinators, but not members.
- **Name:** optional. Without one it shows as "<coordinator>'s Singles Circle" and follows their
  name. The coordinator sees it as "My Singles Circle".

### Getting in
Nobody can apply to join. `POST /circles/:id/join` returns `403 JOIN_THROUGH_MEMBER`. There are
three ways in, and every one needs the person's own yes:

1. **A member brings a friend in.** The friend is asked first. Only if they say yes does their
   profile go to the coordinator, who decides and vouches. The member is never told how it went.
2. **The coordinator adds a friend**, vouching up front. The friend joins once they say yes.
3. **From visitor to member** (slice 2): only through the coordinator, who must vouch.

Further rules:
- Only friends can be brought in or added.
- Someone who says no isn't asked into that circle again for 90 days. A repeat ask looks like
  success and sends nothing.
- Statuses: `INVITED` (waiting for the person) → `REQUESTED` (waiting for the coordinator, when
  brought in by a member) → `ACTIVE`.

### Browsing
- **Members browse their own circle freely** in Discover, with no pass.
- The coordinator can turn this off ("Members browse freely"); members then need a pass, as in 0031.
- The protections stay built in:
  - Only people who chose "Show me in this circle" appear.
  - Matching rules apply both ways.
  - The daily Interested cap applies.
  - "Not now" is never revealed, and blocks hide people both ways.
- Passes remain for people outside a circle: visitors to public circles (slice 2), at most 24 hours.

### New to the circle
- For 3 days (`NEWCOMER_DAYS`) a new member appears first in Discover for everyone browsing that
  circle, with a "NEW TO THE CIRCLE" ribbon and "Welcomed by <coordinator>".
- The newcomer can choose a quiet entrance when they accept.
- Being new never overrides "Show me in this circle".
- The member who brought them in isn't named on the card. Naming them would need the bringer's
  own consent (ADR 0028).

### Visibility, visitors and entry requirements (slice 2)
- **Visibility:**
  - `PRIVATE`: members only.
  - `FRIENDS` (default): friends of the coordinator or of a member can see it and visit.
  - `PUBLIC`: listed in Find a Circle; `listed` mirrors this.
  - Old listed circles became PUBLIC.
- **Visitor passes:** 24 hours, never more. The coordinator sets the mode once:
  - `OFF`.
  - `AUTO` (default): anyone who meets the requirements gets a pass instantly. One visit per
    person per circle every 30 days; at most 10 automatic visits per circle per day.
  - `ASK`: the visitor's profile goes to the coordinator, who decides. "Not now" is silent: the
    visitor keeps seeing "asked".
- **Show me to visitors:** a separate member setting, off by default. Visitors only ever see,
  photo-check and like members who turned it on. Members of the circle can't "visit" it.
- **Entry requirements**, ticked by the coordinator:
  - The options: email verified, ID verified, profile complete with photos, intention set, lives
    in the circle's state.
  - Alárinà checks them when someone accepts a circle invite (`422 REQUIREMENTS_NOT_MET` names
    what's missing) and before a visit.
  - The coordinator sees only ✓ or ✗ on requests and visit requests. They are never checked when a
    member brings a friend in, so the member learns nothing about the friend.

### Friend profiles (slice 3)
- **Friends can see my photos and basics** (`users.share_with_friends`), off by default, switched
  on from the Friends list. It needs a finished profile and records photo-disclosure consent.
- Friends who turned it on show a full-photo profile: name, age, area, bio, interests and photos.
  Never their intention or what they're looking for, and no Interested / Not now: friends are
  friends. `PhotosService.canView` lets an accepted friend see the photos while it's on.

## Still to build

- **Later:** a discreet "Someone new joined" nudge to members, and coordinator invites by email
  (today the person must already be a friend).

## Consequences

- Applying to join and its form are gone from the app. Old pending applications can still be
  decided.
- Friendship is now the trust edge: you can only bring in, or add, people who agreed you know them.
- Members see each other's photos when both are active in a circle where members browse freely
  and the subject is shown there (`PhotosService.canView`).
