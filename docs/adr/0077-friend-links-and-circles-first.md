# 0077: Friend links send at once, requests show who's asking, circles first

- Status: Accepted (owner, 2026-12-24)
- Refines: 0045 (invite links), 0056 (friends first), 0064 (vouched launch), 0069 (everyone has a photo), 0070 (QR), 0039 (companion)

## Context

The owner reviewed a list of bugs and changes on 2026-12-24. Several of them change product
rules: how friend links behave, what a friend request shows, and how fast someone can start a
circle while the team reviews them. Circle creation is the launch goal for the first three months.

## Decision

1. **A friend's link or QR sends the request by itself.** Opening a friend's reusable link (or
   scanning their QR) sends the friend request straight away. Opening it was the yes. The friend
   still accepts, so a slip costs nothing. A retry shows only if sending failed.
2. **A private one-use invite makes you friends at once, with Undo.** A friend's private invite
   link (ADR 0045) opened in the app by someone signed in is accepted and makes the two friends
   immediately. The screen offers Undo, which unfriends quietly. An unnamed invite (ADR 0028)
   names nobody and makes nobody friends. An email invite opens only for the address it went to,
   so a forwarded email can't be used by someone else. A circle invite is claimed through the
   circle's own route as before (ADR 0037).
3. **A friend request shows who's asking.** It carries the asker's main photo, full name, how
   many friends you share and the month they joined, never whether they're single. While the
   request waits, the person asked may see the asker's main photo only (ADR 0069). It closes if
   they say no. The asker sees nothing new.
4. **Requests are compact rows.** Circles shows the newest three, then See all. Tapping a row
   opens a sheet with the details. The Circles inbox lists every request under Friends, and the
   bell counts them.
5. **Set up a circle while your application is pending.** A recommender whose application is
   pending (ADR 0064) may start their circle and invite friends. The circle and its invites are
   saved, but nothing reaches the friends until the team approves. They don't see the invite or
   get a notification, and saying yes is refused with the neutral "isn't taking new members"
   line. Approval sends the held invites. Approving join requests, recommending friends and share
   links still need approval. Someone who never applied still applies first. The apply flow ends
   on "Set up my circle".
6. **Start a Circle everywhere.** Find a circle and the Circles header both offer it. The goal
   chosen in setup (love, helping, both) isn't stored, so nobody is turned away by it.
7. **Team alert.** With `TEAM_ALERT_EMAIL` set, each new application sends the team one email
   with a link to the dashboard (`ADMIN_WEB_URL`). It names nobody.
8. **The launch goal on the overview.** The admin overview shows Circles started this week, real
   people only.
9. **Copy.** No Bible references (Phebe's description, the verse-style labels on the word for the
   day) and no other apps' names. The chat consent card no longer says chats are deleted 90 days
   after they end. That retention for ended chats is unchanged.
10. **One word for the day everywhere.** The app, the server and the Home Screen widget pick the
    day's word from one shared shuffled order by day number, so they always agree. A widget tap
    carries the day, so after midnight it still opens the word it showed.

## Consequences

- An Android app link needs `ANDROID_CERT_SHA256`. The Apple file is served from `APPLE_TEAM_ID`.
  myalarina.com passes `/.well-known/*` to the API.
- The widget's change ships with the next iOS build.
