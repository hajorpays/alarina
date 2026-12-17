# 0065 — MyAlárinà Plus: free to belong, Plus to be seen by the right people sooner

Status: Accepted (product owner, 2026-12-16: "start with see who likes you … and all others for the plus"). The defaults below stand until the owner changes them.

## Context

The product owner wants a paywall and first suggested a week of full access followed by a lock.
On a first draft that only sold small extras, they pushed back: people must **want** Plus, not
settle for the free tier. CLAUDE.md §7 and §17 keep payments behind a replaceable provider
interface (human-assisted premium matchmaking is listed as a future direction); §3 and §5 forbid
holding safety, consent or dignity to ransom; §6.8 keeps matching transparent.

Why not a hard lock after seven days:

1. **The first days aren't usable yet.** Under ADR 0064 a single is seen only once an approved
   recommender vouches for them, which can take days.
2. **Paying members need free members.** Discover, circles and likes only work if everyone stays
   visible and can reply. Hiding or muting non-payers empties the product for the people who pay.
3. **Recommenders are the supply.** They bring every single in and stand behind them.
4. **The pilot pool is small.** "Pay to continue" with few people to see turns into "leave".

So the free tier stays genuinely good, and Plus sells what people most want from a dating app:
**being seen by the right people, sooner, and more privately.**

## Decision

### 1. Free, always

Never behind the paywall:

- signing up, setup, getting vouched, being seen, Be open, joining circles;
- browsing your own circle and Discover under every hard rule;
- **Interested** up to `INTERESTS_PER_DAY` (10), and a like on one photo or prompt with a short
  comment (ADR 0046);
- **likes received**: free members see **how many** people are Interested, and those people
  appear **one at a time inside Discover**, so every like can still become a match. (Refines
  ADR 0031's Likes you list for free members; the list itself becomes Plus.)
- **replying** to anyone, and every chat with a match, friend or circle member;
- everything a **recommender or coordinator** does: circles, vouching, recommending, Match two
  members, check-ins, Spotlight, pass offers;
- everything about **safety and privacy**: block, report, Help, ID verification, consents, data
  export and account deletion.

### 2. MyAlárinà Plus

1. **See who likes you.** The full Likes You list, with photos, to answer in any order.
2. **Today's Best Fit.** Each morning the engine's best fit for you, with plain reasons (shared
   intention, timeline, area, interests), never a score. Free members see the card with its
   reasons and the photo blurred; Best Fit inside a circle pass (ADR 0042) stays free.
3. **Private Mode.** Be seen only by your circles and by people you've said Interested to. Plus
   members in Private Mode can still be found by anyone they've liked, so nobody is shut out of
   a conversation they were invited into.
4. **Trust filters.** Show only people with a verified ID; only people recommended by two or more
   people; only people vouched for by someone in your circles. The filter never reveals **who**
   vouched or which circle a person is in.
5. **Travel Mode.** Meet open singles in another Nigerian city before a trip, or Lagos while
   you're abroad. Both-way rules still apply: you appear to someone only if your chosen city fits
   **their** own preferences, and every hard rule (age, intention, genotype, blocks) holds. While travelling, the destination
   is also the traveller's own location preference (owner, 2026-12-16), so a "Lagos only" setting
   at home doesn't empty a trip to Abuja. Travel applies to open singles; circles keep home.
6. **Unlimited Interested** (a high fair-use ceiling, `PLUS_INTERESTS_PER_DAY`, against abuse),
   and **undo a "Not now"** within a day.
7. **Circle passes on tap.** More visitor-pass requests, passes lasting 3 days instead of 24
   hours, and your requests appear first in a coordinator's list. The coordinator still decides,
   and a "Not now" is still never shown (ADR 0044, 0049). Exactly: a visit to the same circle
   again after **7 days** instead of 30 (`PLUS_VISIT_AGAIN_DAYS`; a free member asking between
   the two gets `PLUS_REQUIRED`, feature `PASSES`); a visitor pass from a visit (automatic, or a
   coordinator's yes) lasts **3 days** (`PLUS_VISITOR_PASS_DAYS`) when the person has Plus at the
   moment it's granted; Plus members' visit requests and members' pass asks are listed first,
   with nothing in the coordinator's view that says why. An ask that wasn't granted still reads
   as "asked" for the full 30 days for everyone, so an earlier re-ask never reveals a "Not now".
   Unchanged: coordinator pass offers and links (1/3/7 days), the pass a coordinator gives a
   member, and a pass given on a friend's ask (ADR 0044, 24 hours).
8. **Your week in numbers.** Private to you: how many people saw your card, how many were
   Interested, which photo or prompt got the most likes. Counts only, never names; a count under
   5 shows as "a few".

Every Plus feature must pass one test: **it changes what the Plus member can do or see, never
whether other people can be seen, reply or stay safe.** New Plus features need a line here before
they ship.

### 3. Later: Plus Concierge

A higher tier in which a person on the team reads the member's profile and hand-picks
introductions each month. Every introduction still needs both people's yes and follows
CLAUDE.md §6.9; staff see only what matching needs, audited. Not built until the team can staff
it; a separate record will cover it.

### 4. Not chosen: paid boosts

Paying to be shown first is the biggest earner on other dating apps, but here it would rank
people by money, against the transparent engine (§6.8). Not offered. If this is ever revisited,
the only acceptable form is a visible "Featured" label so people know why someone appears first.

### 5. The trial and the upgrade moments

- **7 days of Plus** (`PLUS_TRIAL_DAYS`), once per account, starting the first time a **vouched**
  single opens Discover, not at sign-up.
- When it ends the person keeps the free tier; chats, matches, circles and photos all stay.
- The offer appears where the need is felt: the likes count ("6 people are interested. See them
  all with Plus."), the blurred Best Fit, the daily Interested limit, asking for a longer pass,
  after a "Not now" you'd like back. One short sheet, one "Not now", at most once a day.
- Copy stays encouraging (no "you're missing out", no countdowns that pressure).

### 6. Pilot first: founding members

- `PAYWALL_ENABLED` (off by default). While off, nobody is asked to pay and there is no trial;
  everyone has the free tier, and the team can give everyone Plus for testing with
  `PLUS_FOR_EVERYONE`.
- When switched on for the first time, members who joined during the pilot get **Plus free for
  `FOUNDING_PLUS_DAYS` (90)** as founding members.
- The team turns it on once there are enough open singles in Lagos to make Plus worth paying for,
  recorded in `docs/pilot-readiness.md`.

### 7. Payments

- **Phone app:** Apple and Google in-app subscriptions through **RevenueCat** (supports Expo and
  both stores).
- **Web app:** **Paystack** in Naira first, Flutterwave as the fallback. A web purchase is a
  one-off period (a week, a month or three months) that does **not** renew by itself, so there
  is nothing to cancel and no card kept on file; the app reminds them before it ends.
- **One source of truth:** an `entitlements` record per account (plan, source, start, end,
  status), updated only from verified store and provider notifications (signed webhooks, fetched
  back with our secret key as in ADR 0047). The app asks the server; it never trusts the device.
- A `PaymentProvider` interface with a clearly labelled **development mock**; tests always use it.
- **Discreet billing:** store listing, receipts and bank statements say "MyAlárinà Plus", nothing
  about dating, matches or people.
- Cancel any time in the store or in You › Plus; Plus runs to the end of the paid period.

### 8. Prices (to test, not benchmarks)

Starting hypotheses, changeable without a release (`PLUS_PRICES`): **weekly ~₦1,500, monthly
~₦4,500, 3 months ~₦10,000**. Concierge, if built, priced separately.

### 9. Measuring it

With the small-number suppression of ADR 0018: trial starts, trials converted, active Plus by
plan, cancellations, which upgrade moment led to each purchase, and whether **free members'**
replies and matches change after the paywall is switched on. If they fall, the free tier is too
thin, not the free members at fault.

## Consequences

- Plus is wanted for real reasons (see who likes you, a daily best fit, privacy, trust filters,
  travel) while recommenders, safety and replying stay free.
- Free members' likes still reach them, one at a time, so matching keeps working for everyone.
- Private Mode, travel and trust filters add rules to the eligibility engine; each must be tested
  against the existing hard rules and against leaking who vouched for whom.
- Two payment routes and webhooks add moving parts; the entitlement record keeps them consistent.
- Apple and Google take a share of in-app subscriptions; the app may not point people to cheaper
  web prices where store rules forbid it.
- Lawyers should review subscription terms, auto-renewal and refunds (Terms of Service §8 is a
  draft) and Nigerian consumer-protection rules before switching on.

## Open questions for the product owner (defaults in force until answered)

1. Trial length (7 days) and founding-member length (90 days).
2. Prices and which plans to offer at launch.
3. Start with the web app only (Paystack) and add store purchases with the next app release?
4. Which Plus features to build first. Suggested order: See who likes you, Today's Best Fit,
   Private Mode, then the rest.
