# 0036. A circle opens at two singles, and friends can chat

- Status: Accepted
- Date: 2026-12-02
- Refines: [0032](0032-friends-and-singles-circles.md), [0033](0033-several-circles-and-join-requests.md) (circles), [0010](0010-conversation-lifecycle-and-retention.md) and [0016](0016-communication-safety-and-privacy-rights.md) (messaging).

## Context

The product owner doesn't want empty circles. Opening a circle you joined and finding nobody else
there defeats the point. They also asked for friends to be able to chat in the app.

## Decision

### A circle opens at two singles (`CIRCLE_OPENS_AT = 2`, `packages/shared/src/circles.ts`)
- Until it has two ACTIVE members, a circle is not open:
  - it isn't listed in the directory, and it isn't shown to the coordinator's friends;
  - nobody can visit it or ask to join it;
  - nobody browses it, and it sends no Spotlights.
- The coordinator always sees their own circle. They can bring friends in, and each friend still says yes first.
- `MembershipView.open` and `OwnedCircleSummary.open` tell the app. A member of a circle that isn't open yet
  sees "Just you so far" and a "Bring a friend" action, never an empty list.

### A circle never exists without people
- Starting a circle means picking at least two friends (`MIN_FRIENDS_TO_START`). They're invited
  straight away, and each one still says yes first. Without two friends, the API refuses with
  `FRIENDS_REQUIRED`, and the app's create button reads "Pick 2 more friends".
- When the last person leaves, is removed, or steps out of matchmaking, the circle closes
  (`closeEmptyCircles`). "Person" means a member, or a friend who is invited or has asked to join.
  The coordinator is told that the circle closed.
- **The one exception: a declined invite never closes a circle.** Coordinators never see invites,
  so a circle that vanished right after a "Not now" would give that answer away. A circle whose
  only invitees all declined stays closed to everyone (it isn't open below two singles) until the
  coordinator adds someone.
- Migration `20261204130000_close_empty_circles` removed the circles that were already empty.

### Friends can chat
- A conversation is now either a `MATCH` (from an introduction or a circle match, as before) or a
  `FRIEND` chat between two mutual friends. A database check makes sure each one has exactly one source.
- `POST /conversations/friends/:friendId` opens your chat with a friend, or returns the existing one. There is one chat per pair.
- It returns 404 unless the two of you are accepted friends, both accounts are active, and neither
  has blocked the other. So it never says whether two people know each other.
- The same rules as match chats apply:
  - membership-only access: no matchmaker, coordinator or admin path;
  - the separate MESSAGING consent;
  - encryption at rest;
  - daily limits;
  - realtime limited to the two people.
- If you stop being friends, the chat ends. It picks up again if you become friends again.
- Blocking a friend from the chat (`POST /conversations/:id/block`) ends the friendship and hides
  the chat for both of you. They can't open it again.
- In an open friend chat you see your friend's main photo (`GET /conversations/:id/photo`, no-store),
  the same one their circles see, as long as they share photos at all. Their other photos, age, area
  and bio still follow "Friends can see my photos", and the setting says so. The photo goes when the chat ends.
- You can report from a friend chat (`/reports` with `conversationId`). The evidence is captured as
  for a match chat, and the person you report is never told.
- In the app:
  - a friend's profile has "Message {name}";
  - a circle you're in has "Message {coordinator}" while you're friends with them;
  - Chats shows a small "Friend" tag and a Friends filter.
- A friend chat never shows match wording, and the "New for you" match cards leave it out.

## Consequences

- `conversations.proposal_id` is now nullable. Existing rows are `MATCH`.
- Messaging a friend is not matchmaking. It sends no introduction, it adds nothing to the matching pool, and it tells no recommender anything.

**Amendment (2027-01-02):** starting a circle is three steps with the circle filling up at the top: friends (at least two, each vouched for), name and cover, who can find it. With fewer than two friends it says so first and offers Add a friend. It ends on "Invites sent"; the about line moved to the circle's settings. Someone not yet approved sees a full-screen circle play how it goes (you, two friends, they say yes, two of them meet) before the application.
