# 0080: Introduce a friend, and location for your safety friend

- Status: Accepted (owner, 2026-12-30)
- Refines: 0056 (friends first), 0077 (friend requests), 0078 (Safe First Date)
- Supersedes: the "No location sharing" line of 0057, for Safe Date only

## Context

The owner asked for two things in friend chats: share a friend, and share your current location.
A plain contact card would tell someone that a person is on MyAlárinà without that person
agreeing, which §3.1 and 0028 rule out. A location pin in an ordinary chat can be kept and used
to follow someone after a falling-out, and location is personal data that needs a clear purpose.
Both ideas are kept, in the shape that fits those rules.

## Decision

### Introduce a Friend (friend chats)

1. In a friend chat, **Introduce a Friend** sits in the + panel. You pick one of your friends who
   isn't already friends with the person you're chatting with. A card goes into the chat.
2. The person you're chatting with sees **"Ayo wants to introduce you to a friend"** with
   **Sure** / **No thanks**. The friend isn't named to them yet. You, the introducer, see who
   you're introducing.
3. On **Sure**, the friend gets an ordinary friend request from that person, labelled
   **"Introduced by Ayo"**, in their Circles inbox. They see the asker's photo, mutual friends and
   join month, as with every request (0077). **Accept** makes them friends, and the card in the chat
   then names them to both of you, with **Message**.
4. **Not now** is silent, as with every request, and so is the other person's **No thanks** to the
   introducer: you see "waiting" until they're friends or 14 days from the introduction pass. Then a
   waiting request is withdrawn and the card reads **"This introduction has ended"**, so nobody can
   tell a no from no answer.
5. Never a dead end: pairs who can't be introduced (already friends, a block either way, someone
   without a photo, the review world) are left out of the picker or refused without a reason. You
   can have at most 5 introductions waiting, and the same two people at most one at a time.

### Location for your safety friend (Safe Date)

6. Once you've shared a date with a safety friend, the card offers **Share my location** from
   2 hours before the start until you check in. Only your safety friend sees it: never your date,
   never the chat, never staff screens.
7. It uses the phone's location **while MyAlárinà is open** (the "While using the app" permission;
   no background tracking). It's sent when you turn it on, each time the app opens, and every
   2 minutes while it's open. Your friend sees the time of the last update and **Open in Maps**.
8. It stops by itself when you tap **I'm home safe**, when the plan's 24 hours are over, if you stop
   sharing with that friend, or when you tap **Stop**. The point is deleted then, not kept. Stored
   encrypted while it's on.
9. Ordinary chats stay location-free (0057).

## Consequences

- One new message kind (`INTRODUCTION`) and one new friend request source (`INTRODUCTION`); one new
  table for introductions; two location columns on a Safe Date share.
- The phone app needs a new build for location (expo-location, with a purpose string for the
  permission prompt). The web app uses the browser's location prompt.
- The privacy notice lists introductions and Safe Date location, with their retention. The funnel
  (ADR 0075) gets two content-free events: `friend_introduced` and `location_shared`.
