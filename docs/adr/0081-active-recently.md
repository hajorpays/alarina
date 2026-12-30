# 0081: "Active recently" in Discover

- Status: Accepted (owner, 2026-12-30)
- Refines: 0017 (presence only between the two people in an open chat)

## Context

The owner wants Discover to tell whether someone is around. A live "Online now" dot would tell people
you haven't matched with exactly when you're on a dating app, make it easy to watch someone, and put
pressure on replies. 0017 keeps live presence inside an open chat for those reasons. A coarse signal
gives most of the benefit (people reply to people who are around) without those harms.

## Decision

1. A Discover card may show **"Active today"** (used the app in the last 24 hours) or **"Active this
   week"** (the last 7 days). Never "online now", never a time or "last seen", never anywhere but the
   cards Discover already shows that viewer under every hard rule.
2. It comes from when the person's session was last used, which the server already records (at most
   every 5 minutes). Nothing new is collected.
3. **Two-way and on by default**: You → Privacy → "Show when you're active". Turn it off and your
   cards show nothing, and you see nobody else's.
4. It never changes who appears or their order, and Plus doesn't change it.
5. Live presence and typing stay as 0017 has them: only the two people in an open chat.

## Consequences

- `users.show_activity` (default true) and an index on sessions by user and last use.
- `GET/PUT /discover/activity`; `PersonCard.active` is `TODAY`, `WEEK` or null.
- The privacy notice says what is shown and how to turn it off.
