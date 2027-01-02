# 0083: Founding Circles, a launch mode

- Status: Accepted (owner, 2027-01-02)
- Refines: 0020 (switches), 0034 (open singles), 0036 (circles), 0064 (vouched launch)

## Context

For the first two weeks the owner wants people to register, bring their single friends and start
circles, so there are enough people before everyone can meet. Opening the pool with a handful of
people would show each of them almost nobody. Married and partnered people matter here: they know
singles who trust them.

## Decision

1. **One switch**, on the dashboard's Launch page. SUPER_ADMIN and OPERATIONS_ADMIN, with a recent
   sign-in, audited (`launch.founding_started`, `launch.opened`). Off by default; takes effect
   within 10 seconds and needs no deploy.
2. **While it's on, the open pool is closed on the server**: no open singles in Discover, no photos
   or "Interested" through the pool, no suggestions across networks. Hiding it only in the app would
   not be enough.
3. **Circles are untouched**: browsing your own circles, passes, sister circles, chats and matches.
   Someone who already said "Interested" in you can still be answered.
4. **Choices are kept.** "Everyone who fits" can still be turned on, with its usual consent and a
   line saying it starts on opening day. Opening never turns it on for anyone.
5. **Discover says "Opening soon"** with five photo cards to swipe, each
   a question that brings a friend to mind (a friend who joins takes the card), one main action (start a
   circle, or share yours on WhatsApp) and a way to bring a friend. Five is a goal, not a rule:
   circles still open at two (0036).
6. **A head count** is real, rounded down to the ten and hidden under 20.
7. **The Launch page is counts only**: vouched singles by gender and state, circles short of five,
   recommenders waiting. Groups under five are hidden (0018); gender is added up in memory.
   Three goals help decide: 150 vouched singles in Lagos, neither gender above 60%, and 70% of those
   opting in with at least five who fit. They are the team's guesses, not benchmarks. Opening is
   always a person's decision, never automatic.
8. The Plus trial (0065) does not start during the mode, and the App Store review world (0060)
   always has the full app.

## Consequences

- `GET /launch`, `GET/PUT /admin/launch`; the `launch.founding` row in `feature_flags`; no migration.
- `DiscoverView.founding`. App versions without this screen show their usual "Start here" page.
- Nobody is paid or rewarded for bringing people (0066 stands).
