# 0049. A coordinator offers a friend outside the circle a pass, for 1, 3 or 7 days

Date: 2026-12-05 · Status: Accepted

## Context

The core story: AY runs a circle of single friends. His friend Tola asks to meet someone, so AY
gives her a pass to look through his circle for a while. Until now a coordinator could only give
a pass to someone already in the circle (and members of a circle that browses freely don't need
one), while an outsider could only ask to visit for 24 hours. AY couldn't hand Tola a pass, or
choose how long it lasts.

## Decision

- **Offer.** From "Pass for a friend", a coordinator picks a friend who isn't in that circle and
  a length of 1 day, 3 days or a week (`POST /circles/mine/pass-offers`). Only accepted friends;
  not someone already in the circle; one open offer per friend per circle.
- **Their yes.** Nothing starts until the friend says yes (`POST /circles/pass-offers/:id/respond`),
  from their Circles inbox or the coordinator's page. The pass then runs for the chosen days from
  that moment. It is a visitor pass: they see only members who chose "Show me to visitors", and
  can say "Interested" as usual. An offer stays open for 7 days.
- **Never revealing an answer.** The coordinator sees "Offered" until the offer lapses, whatever
  the friend did. A pass that came from an offer is never listed among the circle's visitors.
  Offering to a friend who isn't single or isn't set up looks the same to the coordinator; that
  friend just never sees it (ADR 0048), so it never says who is single.
- **Take back.** The coordinator can withdraw an offer (the app asks first); a pass already
  running ends.
- **Pass link, for someone not on the app.** The coordinator shares a one-use link
  (`/p/<token>`, WhatsApp or anywhere) for the chosen length. It opens the app, or a page with the
  app store links for someone new, and survives sign-up like a circle link. The first person to
  open it while signed in becomes the coordinator's friend (they chose to open what the
  coordinator sent) and gets the pass offer; opening it is their yes, so the pass starts at once
  if they're a single who's set up, otherwise it waits in their Circles inbox. After that the link
  works only for them. An unopened link lasts 14 days, shows in "Links not opened yet", and can
  be stopped (asks first). Someone not single who opens it just becomes a friend.
- Passes from offers don't count against the friend's own 24-hour visits or the circle's daily
  automatic visits.

## Consequences

- New tables `circle_pass_offers` and `circle_pass_links`, and `circle_passes.from_offer`
  (migrations `20261213090000_circle_pass_offers`, `20261214090000_circle_pass_links`).
- Members of a circle still browse it without a pass (ADR 0032); "Give a member a pass" remains
  only for circles where members don't browse.
- Opening a pass link shows the coordinator that person's name under "Offered" (they're friends
  now), but never whether they said yes.
