# ADR 0031: Circles, passes, Interested / Not now, Spotlight, and the mobile redesign

- **Status:** Accepted (product owner, 2026-11-29)
- **Refines:** 0002 (pairings), 0007 (ID verification), 0013 (private participation), 0015 (introductions), 0027 (photos)

## Context

The product owner redefined the core experience as **"friend of friends"**. A recommender is a friend who knows several single people and helps them meet. They asked for five things:

1. Match two friends: enter their details, the app emails them, and they onboard and match.
2. Give one friend gated access to the recommender's list of friends, swipe-style. A mutual yes is a match, and the recommender can switch the access off.
3. An "urgent" option that matches a friend against the recommender's whole list, once a week.
4. Suggest a friend to another recommender.
5. A list of recommenders, with top recommenders, where people can ask to join a circle. The recommender decides who gets in.

Photos are visible inside a circle, not publicly. The owner accepted the **safer versions** listed below. ID verification is **not required for now**.

## Decision

### Circles
- Each user may run **one circle** (`Circle`). Members are `CircleMember` records: REQUESTED, ACTIVE, DECLINED, REMOVED or LEFT.
- A recommender approves a join request with a **vouch**: "I know them personally" or "I know them through a friend". The vouch is shown on the member's card.
- Being in a circle is **not** visibility. Each member controls their own **"Show me to people my recommender lets in"** switch (`showInCircle`) and their own **"Open to a Spotlight"** switch. The recommender cannot set either.
- A request that was REMOVED, or recently DECLINED, is silently ignored. The requester is never told whether they were declined. Pending requests are capped at 10 per person.

### Passes (safer version of "gated swipe")
- A recommender gives a member a **pass** (`CirclePass`). The pass lets that member see the circle's shown, eligible members in Discover.
- A pass expires after **7 days** (`CIRCLE_PASS_DAYS`). The recommender can end it at any time, and it also ends when the member leaves or is removed.
- Discover shows one card at a time with **Interested** or **Not now**. There is no "smash or pass" wording.
- Interested is capped at **10 per day** (`INTERESTS_PER_DAY`). A "Not now" is never shown to anyone. Interests expire after **14 days** (`INTEREST_TTL_DAYS`).
- The other person sees an Interested in **Likes you** and can match or decline quietly. If both sides said Interested, they match straight away.
- A match creates a CONFIRMED `CIRCLE_MATCH` introduction with both parties APPROVED and the recommender recorded as INITIATOR facilitator. It also opens the private conversation. Messaging still needs its own one-time agreement (ADR 0016).

### Spotlight (safer version of "urgent")
- A recommender **offers** a Spotlight. Nothing is sent until the friend **agrees**.
- Each recommender can offer one Spotlight per week, and each friend can receive one per week.
- An accepted Spotlight sends the friend's card as an Interested to at most **10** eligible, opted-in members, chosen at random (`SPOTLIGHT_MAX`).
- It is never labelled "urgent" and never reveals that someone is in a hurry.

### Directory
- Recommenders **opt in** to being listed. The directory shows bands such as "10+" instead of exact counts.
- Ranking uses matches × 10 + members and is not public as a score.
- The directory lives in a separate **Find a Circle** screen. The Circles tab does not show random circles.

### Friends' circles
- The Circles tab lists only circles your people are part of (`GET /circles/network`). "Your people" are recommenders whose circle you're in, members of your own circle, and people you've matched with.
- A circle counts when one of your people owns it or is **shown** in it. Hidden members never count.
- Only listed circles appear. The list gives "You know {owner}" or "N people you know" and never names which friend is there.

### Join applications
- Joining is an application to the owner, with three required parts:
  - how you know them: friends, through a mutual friend (with their first name), or not met yet;
  - a hello of 20–280 characters;
  - an explicit "share my profile and photos with {owner}".
- Applying needs an active profile and at least one photo. It records photo-sharing consent, as being shown does.
- While the application is pending, the owner can see the applicant's card and photos, and no one else can. A declined applicant's photos are hidden from the owner again.

### Gender
- Cards use each person's own gender and "interested in" answers, checked against `MATCHING_ALLOWED_PAIRINGS`. Opposite gender is not hard-coded.
- The pairings default stays empty until ADR 0002's legal sign-off. Local development sets `WOMAN:MAN,MAN:WOMAN`.

### Photos (refines 0027)
- A member may upload up to **6 photos**, with the first as the main photo.
- A photo is served only through `PhotosService.canView`. The subject needs photo-disclosure consent, an active profile, an active account, and no block either way. In addition, at least one of these must hold:
  - the viewer holds an active pass to a circle where the subject is an active, shown member;
  - the viewer owns a circle the subject belongs to;
  - there is a pending Interest either way;
  - the two have a confirmed introduction.
- Sending Interested, agreeing to a Spotlight, or switching on show/Spotlight grants photo-disclosure consent, which needs at least one photo.
- Photos are fetched with a Bearer header, held in memory only and never in the disk cache. There is no download button.

### Match two friends and ask a recommender
- These reuse the direct-introduction (ADR 0015) and network-referral (ADR 0006/0015) engines.
- Circle members are selectable as `circle:<memberId>`. Friends without an account are invited by email first (ADR 0012/0022).

### ID verification (refines 0007)
- `REQUIRE_ID_VERIFICATION` defaults to **false**. When true, the ADR 0007 behaviour returns.
- Identity indicators remain separate and are never presented as a safety guarantee.

### Mobile redesign
- The app has **four tabs** in the native tab bar, which uses Liquid Glass on iOS 26: Discover, Circles, Chats and You.
- The app follows the system **light/dark** appearance, per Apple HIG. It uses one coral-red accent, after the owner's Dribbble reference.
- People are shown as full-bleed photo cards with a glass name panel. Glass uses `expo-glass-effect` where available, with `expo-blur` elsewhere.
- Onboarding is cut to About, Intentions, Age and area, Lifestyle, Interests, Photos (at least one) and Review.
- Removed from the app: Trusted Circle management, recommendations, verification, ask-for-help, the matchmaking pool screen and the old introductions tab. The API keeps them.
- Welcome screens use bundled model photos from Unsplash, credited in docs/brand.md and never shown as members.

## Consequences

- CLAUDE.md §3.1 ("no browsing or swiping") is refined. Browsing is allowed only inside a circle, by explicit pass, among members who chose to be shown, and with a daily cap. There is no public directory of people, only of recommenders who opted in.
- Abuse surface: passes expire, recommenders can remove members and end passes, and block/report still apply. A recommender never sees who passed on whom, or any chat.
- Pending: legal review of the pairings and photo-sharing consent text before launch (ADR 0002). A pilot decision on whether to bring back required ID checks.

## Update (2026-11-29): Friends are people

The Friends tab lists your people, not circles: the recommenders whose circle you're in and the friends in your own circle (`GET /circles/friends`). Fellow members of a circle are not listed, and a friend's photo shows only where the photo rule already allows it (they're in your circle and share photos), otherwise their initial. Tapping a friend opens their page (`GET /circles/friends/:userId`); their single friends appear there only while you hold their pass (the same cards as Discover, `?circle=`). Without a pass the page says how to get one (ask, or apply to join).

## Update (2026-11-29): asking for a pass

A member with no pass can ask their recommender for one (`POST /circles/:circleId/pass-ask`). The recommender gets a generic notification and sees the ask in Mine with "Give a Pass" or "Not now" (`POST /circles/mine/pass-asks/:memberId/dismiss`). "Not now" is silent: the member keeps seeing "You asked … for a pass" and can ask again after `PASS_ASK_WAIT_DAYS` (3). Asking again while an ask stands sends nothing. Giving the pass closes the ask. Only ACTIVE members can ask, and only without an active pass.

## Update (2026-11-30): swiping in Discover

The product owner chose swipe gestures for Discover, replacing CLAUDE.md §3.1/§12's "no swiping" for this screen only. The answers and rules are unchanged: one card at a time, only people in circles you hold a pass for, the daily Interested cap, and a "Not now" never shown to anyone.
- Right = Interested, left = Not now, up = Maybe later. A stamp says which while you drag. The buttons do the same.
- Maybe later is kept on the device only (ids in the encrypted store, cleared on sign-out). Those people come back after everyone else, or from the header.
- Mistakes: Undo takes back the last Not now. Second thoughts (`GET /discover/not-now`, `POST /discover/:userId/undo`) lists and takes back any Not now from the last `UNDO_NOT_NOW_HOURS` (24). Nobody is told. An Interested can't be taken back this way, because the other person may already have been notified.
- Full screen shows the photos only, with the same gestures.

## Addendum: Discover photos (2026-11-30)

- Each photo has a `discover` flag. The main photo always shows; up to `DISCOVER_PHOTOS` (3) in all, set with `PUT /participants/me/photos/:position/discover`.
- People browsing a circle (pass or membership) can fetch only Discover photos; the server returns 404 for the rest. Friends who are shared with, matches, interest parties and the owner see all.
- Existing photos 1–2 were backfilled as shown in Discover.
