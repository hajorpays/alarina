# 0072 — Something to be proud of: badges, the Love profile, and a Word for the day widget

Status: Accepted (product owner, 2026-12-22: "proceed", building the recommended order: matchmaker
identity and share cards, then the Love profile, then the Word widget).

## Context

The owner wants members to have an identity they're proud of and can share (like "Top 1%
Listener"), onboarding that feels like an investment, and a widget. MyAlárinà's rules shape all of
it: nobody is ranked publicly, no declines or outcomes are revealed, matchmakers never learn what
happened between two people (ADR 0043), and a Home or Lock Screen shows no names or photos (ADR 0035).

## Decision

1. **Levels and badges come from the member's own actions only.** Never from anyone else's outcome
   (a match, a reply, a decline), so a level can't tell a matchmaker what happened between two
   people. Never a ranking, and only the member sees them (`GET /identity`).
   - Matchmaker levels (shown to approved recommenders and anyone who has vouched):
     **Alárinà** (vouched for a first friend), **Trusted Alárinà** (5), **Circle Builder** (a circle
     of 10 singles), **Master Alárinà** (10 vouched and 5 introductions sent). "Vouched" means a
     place in a circle you run, or a recommendation the friend accepted.
   - Badges: **Founding member** (joined before `FOUNDING_MEMBER_UNTIL`, default 1 July 2027),
     **Vouched for by 3 friends** (singles only), **Brought 3 friends in** (ADR 0066's rule), and a
     **7-day kind word streak** (days the word for the day was opened, kept on the device only).
2. **Share cards.** Tapping a level or badge you've earned makes a story-shaped card (flat coral,
   your first name, the badge, "myalarina.com"), shared as an image from the share sheet. Nothing
   about anyone else is ever on it.
3. **The Love profile.** Five optional, playful questions (how you show love, ideal weekend, how you
   keep in touch, first date, what's been hardest), one per screen, saved as you go
   (`users.love_profile`, `GET/PUT /identity/love-profile`, each answer checked against its options).
   It ends with your love type (for example "The Romantic, with a travel bug"), a companion tip for
   what's been hardest, and a share card. It's offered at the end of setup ("Find your love type ·
   1 min"), on You, and once by the companion on days 1–3 after setup. Yours only: never shown to
   anyone, never used to hide or rank anyone; it's in your data export and deleted with your account.
   Kept out of the required setup on purpose, so finishing setup stays short.
4. **Word for the day widget** (Home Screen small and medium, Lock Screen rectangular). The app
   shares the list of words for the member's companion; the widget picks the day's word itself, so
   it changes every morning without the app. It shows only the word: no name, photo or app name.

## Consequences

- One table column, one migration, an `identity` module, two app screens (Your Badges, Love profile).
- The widget is native: it ships with the next App Store build, not an over-the-air update.
- Later, with the owner's go-ahead: Love profile answers could add a shared "why you might get on"
  reason between two people who both agreed to show it.
