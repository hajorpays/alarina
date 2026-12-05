# 0034. Open singles in Discover, a required photo, and no anonymous introductions

- Status: Accepted (built)
- Date: 2026-12-02
- Refines: CLAUDE.md §3.1, §6.4, §6.8, §6.10 C, §14 and ADRs [0015](0015-matching-and-introductions.md), [0027](0027-member-photos.md), [0031](0031-circles.md). Where they conflict, this ADR wins.

## Context

Pilot feedback from the product owner: a newcomer who has no friends on Alárinà yet saw an empty
Discover and a separate "Introductions" screen with an anonymous "someone may be right for you"
card. It was hard to understand, there was nothing to look at, and the product owner expects to
lose those people. They asked for:

1. A photo to be required for everyone.
2. Setup to end with a choice of how to meet people: be open to other singles, join a circle,
   or start a circle.
3. A newcomer to see real people in Discover on day one.
4. The separate Introductions flow to go.

## Decision

### Open singles (refines §3.1)
- "Be open" is the existing platform-matching opt-in (`matchmaking_pool_settings` OPTED_IN plus
  `PLATFORM_DISCOVERY` consent). It now means: **I see, and can be seen by, other open singles
  who fit.** It is explicit, separately consented, and can be paused or turned off at any time.
- It is **two-way**. You see open singles only if you are open yourself.
- Only **signed-in, active participants with a photo** who meet every readiness rule (consents,
  available to meet, not paused, not restricted, ID verification when `REQUIRE_ID_VERIFICATION`
  is on). For the pilot, a verified email plus a photo is enough.
- Every hard constraint from §6.8 still applies **in both directions**: gender pairings, each
  person's age range, compatible intentions, deal-breakers and blocks. People who don't fit never
  appear, and their photos return 404.
- This is **not a public directory**. Nothing is on the web, searchable by name, or visible
  logged out. Cards show what circle cards show: first name, age, area, intention label, bio,
  interests, and the photos the person chose for Discover. They carry the line "Open on Alárinà".
- The engine's score only **orders** the cards (best fit first). Scores are never shown.
- Interested / Not now, the daily cap, "Second thoughts" and undo work as in circles. A "Not now"
  is never shown to anyone. A mutual Interested creates a confirmed `OPEN_MATCH` introduction
  with no facilitator, and a private conversation.
- Data: `interests.circle_id` is nullable and `InterestSource` gains `OPEN`. `ProposalType` gains
  `OPEN_MATCH`. Photo access (`PhotosService.access`) gains one way in: both open and a fit,
  limited to Discover photos.

### A required photo (refines §6.4)
- Product reason: everyone you can meet has a face, and a face is what makes Discover worth
  opening. Setup cannot finish without at least one photo. `photos` is a missing onboarding
  section, and activation is refused until one exists. Being open also needs a photo.
- Controlled by `REQUIRE_PHOTO` (default `true`). It is off in most automated suites, which
  predate this ADR and onboard without photos.
- Existing active members without a photo see an "Add your photo" screen in Discover.
- Photos are still only visible to the audiences their owner chose: open singles who fit (if
  open), circles, friends who were allowed, and matches.

### How to meet (the last setup step)
- Setup ends with three choices, any combination: **Be open** (selected by default, with the
  consent line about what it shares), **Join a circle**, **Start my circle**. Finishing activates
  the profile, turns on being open if picked, and goes to circle creation, the circle list, or
  Discover.

### No more anonymous introductions (refines §6.8, §6.10 C)
- The engine no longer creates `PLATFORM_DISCOVERED` proposals. It orders open singles in
  Discover instead, which keeps platform-wide matching across unrelated networks as a core mode.
  The old behaviour stays behind `PLATFORM_PROPOSALS` (default `false`) so its tests still run.
- With proposals off, each matching run closes any `PLATFORM_DISCOVERED` proposal still waiting
  for answers as `EXPIRED`, which looks the same as a normal expiry. Nobody is told who did what.
- The Introductions screen is removed. Old links redirect to Discover. Friend-made introductions,
  referrals and the introduction detail screen are unchanged.
- The Be open switch lives in the You tab and on Discover before you can see anyone.

## Consequences

- A newcomer who knows nobody sees people on day one, as long as other open singles fit them.
- Being open exposes a person's Discover photos and basics to more people than a circle does.
  This is why it is two-way, separately consented, paired with the full hard-constraint check,
  and reversible at once.
- Platform matching is still covered by tests in both forms: `open-pool.e2e-spec.ts` covers the
  new form, and the existing introductions suites cover the old one behind the switch.
- Needs Nigerian legal and privacy review before public launch, like the rest of §11.
