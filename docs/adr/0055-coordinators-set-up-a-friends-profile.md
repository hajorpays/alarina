# 0055 — A coordinator sets up a friend's profile; the friend says yes by email

- Status: Accepted (product owner, 2026-12-07)
- Updated: 2027-01-02 (owner): without a yes, the friend's details are deleted; the page is in the member app.
- Refines: 0037 (circle email invites), 0032 (who can be in a circle), 0030 (people without an account).

## Context

Coordinators usually know their single friends well and already have good photos of them. Many
of those friends are shy: asking them to download an app, sign up and fill in a profile is the
step where they drop off. The product owner wants a coordinator to set up the profile for them,
so the friend only has to agree.

The first idea showed the profile to others ("gets a few swipes") before the friend had agreed.
That would expose a real person's photo to strangers without consent (CLAUDE.md §3.2, NDPA), and
anyone could use it to post someone else's photos. The owner agreed to this version: **nothing is
shown until the friend says yes**, but saying yes doesn't need the app.

## Decision

**The coordinator (phone app).** From Bring a friend → *Set up a friend*: one face photo, the
friend's name and email (all required), and an optional note. The draft is visible to nobody
else. Sending it rides on the circle email invite (0037): the hashed one-use link, per-person
limits, do-not-contact list and 14-day expiry. The coordinator sees **Waiting**, then **Shown**
once the friend agreed, then **Joined** once they sign up; a "no" or silence reads Waiting until
the invite expires. They can take it back at any time, which also removes a shown profile.

**The friend (email, then a short web page).** The email says "*Lolade set up a profile for you
on Alárinà*" and links to `/s/<token>`, which shows the photo and name Lolade used, with:
- **Show me in Lolade's circle** — no account needed. One question per screen: I'm 18+ and
  single; I'm a man / woman; date of birth; where I live; what I'm looking for; the ages I'd like
  to meet; children; smoking and drinking; then agree to the terms, the privacy notice and showing
  the photo. These are the facts the hard rules need; nobody guesses them for the friend.
- **I'll set up the app myself** — store links; signing up with the invited address turns the
  invite into an in-app circle invite, as in 0037.
- **No thanks** — closes it, with the usual "don't contact me again".

If the address already has an account, the page says to open the app instead, and nothing is
shown (the account's own settings and consents stay in charge).

**No yes, no details (2027-01-02).** "No thanks" deletes the friend's photo, name, email and note
at once; so does no answer by the invite's expiry (14 days), and Hide, the coordinator taking it
back, or 30 days shown without signing up. All that stays is the invite's keyed fingerprint, so the
same address isn't asked again and again (0009); the row goes after 180 days as for any invite.
Because a missing name would give a "no" away, the coordinator sees every waiting set-up as "Your
friend, sent 2 Jan", with no name or photo; the name shows once the friend has said yes.

**Where the page lives.** `/s/<token>` is a page of the member app's web build
(`apps/mobile/src/app/s/[token].tsx`), open with or without an account. The separate website that
served it was stopped on 2026-12-14, and until 2027-01-02 these links opened nothing.

**While shown.** Saying yes creates a *hosted* account (`users.hosted_at`) with the profile, the
consents (source `HOSTED_PROFILE`) and an active membership of that one circle. It is shown only to
that circle's members, never to visitors, in open Discover, Spotlight, Match Two Members or
introductions, and nobody can message it. Cards say "Profile set up by Lolade". Genotype is
unknown, so the hidden genotype rule (0038) shows it to AA members only. It stays for 30 days.

**Interest.** When members say Interested, the friend gets at most one email a day, between 9am
and 8pm Lagos time: "*3 people in Lolade's circle are interested. Get the app to see who.*" It
never names anyone. Every email has **Hide my profile** (one tap, no sign-in), which deletes the
hosted account at once.

**Signing up.** Signing in with the invited address (email code, Google or Apple) opens the
hosted account: it becomes an ordinary account, the interests are waiting, and the app's setup
asks for anything still missing. Until then the hosted account can't sign in to anything else,
has no session and receives no other notifications.

**Ending.** After 30 days without signing up, or on Hide, or when the coordinator takes it back,
the hosted account, its photo, consents and interests are deleted. Drafts never sent are deleted
after a day.

## Consequences

- New table `profile_drafts` (one per circle invite that carries a profile) and `users.hosted_at`
  (migration `20261220090000_profile_drafts`). The photo is encrypted like every profile photo.
- The link in the email is the proof of the address (as for 0037's web page); a forwarded email
  lets the reader answer. The questions are the friend's own answers, kept as consents and audit
  records.
- The page needs no account or download, because the friend may have neither yet.
