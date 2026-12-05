# 0041 — Circle join links replace email invites; Spotlights can be withdrawn

Status: Accepted (2026-12-04). Refines 0032 and 0033; supersedes 0037 for new invites.

## Context

Inviting a friend into a circle by name and email (0037) was slow and needed the friend's
address. The owner wants a shareable link instead, sent however people already talk (WhatsApp,
SMS, anything). The owner also wants a coordinator to be able to take back a Spotlight, and every
"take back" action to ask "Are you sure?" first.

## Decision

**Circle links.**

- The coordinator and any active member can share a link: `<web>/c/<token>`. A random
  32-byte token; only its SHA-256 hash is stored (`circle_links`). Each share makes a new link;
  links last 30 days and let in at most 50 people. "Stop links I've shared" ends all of yours.
- The web page opens the app (`alarina://c/<token>`) or points to the app stores. A store can't
  carry the link through an install, so someone new is told to tap it again after signing up.
- **Opening the link yourself is your yes.** Nobody is ever added without acting.
  - Coordinator's link: you join straight away if your profile and photo are done and you meet
    the circle's requirements; otherwise the invite waits and you say yes once you're set up.
  - Member's link: you're put forward, and the coordinator decides (same as a member bringing a
    friend in, 0032). Only coordinators add people.
- Removed people, people who said no in the last 90 days, blocks, a used-up or stopped link,
  and a member link whose sharer has left all get the same "this link isn't working" answer.
  A coordinator's quiet "Not now" still looks like a waiting request (0033).
- Inviting by email is removed from the app and the API. Invites already sent keep working
  until they expire (claim, list and withdraw remain).

**Friend code links.** Sharing your friend code includes `<web>/f/<code>`; it opens Add Friends
with the code filled in. The code was already shared openly, so the link adds no new exposure.

**Spotlight withdrawal.** The coordinator can withdraw this week's Spotlight. Offered and not yet
agreed: it ends. Already sent: every unanswered "Interested" it sent is expired, so those members
stop seeing it. A match already made stays: two people said yes.

**Confirmations.** Ending a pass, withdrawing a Spotlight, stopping links, removing a member,
leaving a circle, unblocking, withdrawing consent and removing faith each ask first.

## Consequences

- Links can be forwarded. The 30-day expiry, the 50-person cap, "Stop links" and the
  coordinator's own Remove limit that; everyone who joins still meets every singles-only rule.
- No universal links yet: the web page's "Open in Alárinà" button uses the app scheme.
  Adding associated domains / app links later would open the app directly from the link.

## Addendum (2026-12-04): one member in the Spotlight at a time

A circle has at most one live Spotlight: offered and waiting for the friend's yes, or sent and
within its 7-day run. The coordinator can pick the next member when that run ends, or at once by
withdrawing the current one (which asks first). This replaces "one Spotlight a week". A person
also can't be in two Spotlights at once across circles.
