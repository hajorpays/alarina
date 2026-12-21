# 0033. Several circles, join requests, and coordinator-only visibility

- Status: Accepted (built)
- Date: 2026-12-01
- Refines: [0032](0032-friends-and-singles-circles.md). Where they conflict, this ADR wins.

## Context

Product feedback on 0032:
- Coordinators wanted separate groups (work friends, church friends) with their own settings.
- People who can see a circle wanted to ask to join it.
- Seeing a circle because a friend is a member of it quietly told you that friend is single.

## Decision

### Several circles per coordinator
- A coordinator can run up to 5 circles (`circles.owner_id` is no longer unique). Each circle has
  its own name, cover, visibility, visitor passes, entry requirements and members.
- A friend can be in more than one of your circles. They say yes to each one separately.
- API: `GET /circles/owned` lists your circles with how many are waiting in each.
  `POST /circles` starts another circle. `?circle=<id>` picks which circle the `mine` endpoints
  act on; without it they act on your first circle. Actions on a member, pass or visit request
  find the circle themselves.
- Mobile: a circle switcher sits on the Mine tab, ending in a "New circle" card. The switcher has
  a prominent "Add friends" button.

### Join requests are back
- Anyone who can see a circle may ask to join it: `POST /circles/:id/join` with an optional note
  and `shareProfile: true`. The coordinator sees their card and photos, then decides.
- Asking has the same rules as accepting an invite:
  - an active profile;
  - the circle's entry requirements;
  - photo sharing on.
- A person can have at most 5 open requests at a time.
- When the coordinator approves a stranger (`NOT_MET`), no vouch is needed. A friend still gets
  "how do you know them?".
- A coordinator's **"Not now" is never shown**. For 90 days the request keeps reading as waiting
  (`quiet_decline`). Asking again during those 90 days looks like success and reaches nobody. The
  coordinator can still change their mind and add the person.

### Singles only
- Only people with an active matchmaking profile can be members. Accepting an invite and asking
  to join both check this.
- Asking to join also needs the person to tick "I'm single and open to meeting someone"
  (`single: true`). Invites say "For singles only".
- Stepping out of matchmaking (withdraw) leaves every circle. It also:
  - ends any passes and pending Spotlights;
  - drops open invites, join requests and visit requests.

  Coordinators see the member gone, with no reason given.
- Coordinators may be married or partnered: they run circles but are never members.

### Coordinator-only visibility
- `FRIENDS` visibility now means **friends of the coordinator**. Friends of members no longer
  count.
- "Circles from your friends" (`/circles/network`) lists only circles your friends coordinate.
- Being a member of a circle is never shown to that member's friends.
- On a friend's page you see the circle they run, not circles they belong to.
- Members still bring friends in through the existing flow. Those friends need not know the
  coordinator.

### Smaller pieces
- Partner step: one tap on "Same age or older / Open to younger / Any age" fills the two-way age
  range from your own age. The slider still fine-tunes it. This is not a gender rule.
- When a friend hasn't turned on "Friends can see my photos" (off by default), their page says
  they keep their profile private.
- A coordinator can suggest introductions between members of any of their circles. A person in
  two of your circles appears once, labelled with one of their circles.

## Consequences
- Old `JOIN_THROUGH_MEMBER` answers are gone. Older app builds get a normal join response instead.
- Circles that relied on members' friends to be found must switch to Public to keep that reach.

> 2026-12-21 (owner): newcomers not yet in a circle see **Start here** on Discover, led by **Circles near you**: listed circles in their own state first (then anywhere), each with Visit and Ask to join, and "See all" to Find a Circle. Find a Circle opens on the member's state ("Near you · Lagos") when there are circles there; Everywhere is one tap away. Nothing new is shown about anyone: the same listed circles as before, only ordered by place. The section is left out when there is nothing to show.
