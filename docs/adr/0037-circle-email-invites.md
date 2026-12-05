# 0037. Invite a friend into your circle by email

- Status: Accepted
- Date: 2026-12-03
- Refines: [0032](0032-friends-and-singles-circles.md) (who can be brought into a circle), [0012](0012-nomination-and-invitation-design.md) and [0022](0022-email-invitations-brevo.md) (email invitations).

## Context

The product owner wants a coordinator to add friends who aren't on Alárinà yet. The coordinator
enters a name and email. The friend gets a private link that leads to the app, and joins the
circle from there.

Two parts of the first idea clashed with existing rules, and the owner agreed to change them:
- **"Join automatically if already on the app."** Nobody is put in a circle without their own yes
  (CLAUDE.md §3.2, ADR 0032). If people with accounts joined instantly and others didn't, the
  coordinator could also tell whether an address had an account (§6.2 forbids revealing that).
- **"The link carries the invite through the app store install."** That needs a paid
  deferred-deep-link service. The invited address carries it instead.

## Decision

- **Riding on email invitations.** `nominations.circle_id` (migration `20261205120000_circle_email_invites`)
  marks a nomination as an invite into that circle. It reuses everything nominations already
  have: the hashed one-off link, Brevo delivery, the per-person limits, `contact_suppressions`
  opt-outs and the 14-day expiry. Circle invites are always email and always name the coordinator.
- **Same steps for everyone.** The coordinator sees the same answer whether or not the address
  has an account. The invite becomes an in-app circle invite (`circle_members.status = INVITED`,
  with the coordinator's vouch) only when the invitee:
  - signs up or signs in with the invited, verified address (`claimByEmail`, run when their
    circles are listed); or
  - opens the link in the app while signed in (`POST /circles/email-invites/claim`, deep link
    `alarina://i/<token>`). The link then stops working for anyone else.
- **They say yes in the app.** Joining uses the existing invite: `acceptInvite` needs a finished
  profile with a photo, so they're only seen in the circle once their details and photo are in.
  Until then the invite card says "Finish setting up" and waits. Saying yes also makes them
  friends with the coordinator.
- **What the coordinator sees** (`GET /circles/mine/email-invites`): "Invited" until the person
  joins, then "Joined". An invite that was declined, or never taken up, reads "Invited" until it
  expires, then drops off. Opening the link or saying no is never shown. The coordinator can
  cancel an invite; that also removes the in-app invite if it was picked up.
- **The web page for the link** (`/i/<token>`) shows the circle's name and three steps: get the
  app, sign up with the invited address, then add details and a photo. It has buttons to open
  the app and to go to the App Store or Google Play (`NEXT_PUBLIC_APP_STORE_URL`,
  `NEXT_PUBLIC_PLAY_STORE_URL`; until those are set it says "Coming soon"), plus "No, thank you"
  with the usual do-not-contact option. Accepting on the web leaves a circle invite open, so the
  app can still pick it up.

## Consequences

- No new tables. The coordinator's email invites count towards the nomination limits.
- Someone who signs up with a *different* address only gets the invite by opening the link in
  the app.
- The store links and universal links (`https://…/i/<token>` opening the app directly) wait until
  the apps are published.
