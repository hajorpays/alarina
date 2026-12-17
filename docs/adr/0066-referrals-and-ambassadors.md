# 0066 — Referrals and ambassadors: give a week, get a week; ambassadors earn from Plus, never from vouches

Status: Proposed (product owner, 2026-12-17: "I want people to sell the app on my behalf"). The
defaults below are suggestions until the owner accepts them; nothing here is built yet.

## Context

The product owner wants people to sell MyAlárinà for them. Growth already runs through people:
friends come in through invite links and friend codes (ADR 0045, 0056), approved recommenders
vouch for every single who is seen (ADR 0064), and Plus is the paid tier (ADR 0065).

Rewarding referrals risks the very things that make the product work:

1. **Vouches are the trust signal.** If vouching, or bringing in sign-ups, earns money, people
   vouch for anyone and a vouch stops meaning anything (§3.4, ADR 0064).
2. **Joining reveals something private.** Being seen means being single and looking. A reward
   that fires when "your friend became visible" tells the referrer exactly that (§3.1).
3. **Paying per sign-up pays for fake accounts.** Rewards must follow events that cost a fraudster
   something real.
4. **Money flows add legal duties.** Commissions are income (tax), payouts need to reach the right
   person (identity), and store purchases have their own rules.

So the rule throughout: **reward people for paying members and for real members, never for
vouches, never for sign-ups, and never in a way that tells anyone who joined, who is single or
who paid.**

## Decision

Two layers. Layer 1 is for every member and pays in Plus time. Layer 2 is for a small group of
approved ambassadors and pays in money, only out of Plus revenue already received.

### 1. Layer 1 — "Give a week, get a week" (every member)

- Every member's existing invite link and friend-code link (ADR 0045, 0041) carry their referral.
  Nothing new to share, no separate code.
- A referral is recorded **once, at account creation**, from the link that created the account
  (first link wins; it can't be added or changed later).
- **The friend qualifies** when their account is at least 7 days old, setup is finished, and they
  are **either** seen (a vouched single) **or** an approved recommender. Either path counts the
  same, so the reward never reveals which one the friend is.
- **Both get 7 days of Plus** (`REFERRAL_REWARD_DAYS`), as a new entitlement source `REFERRAL`.
  At most `REFERRAL_REWARDS_PER_YEAR` (8) rewards per referrer.
- **Rewards arrive in a weekly batch with no name attached:** "You've earned 7 more days of Plus
  for bringing friends to MyAlárinà." Grouping and delay stop the timing from pointing at one
  person.
- The new friend's reward starts on its own, from the day they qualify, with no mention of who
  invited them beyond what the invite already showed.
- While `PAYWALL_ENABLED` is off, rewards are recorded and become Plus days when it's switched on,
  added after the founding period (ADR 0065 §6).
- Copy stays warm and simple ("Give a week, get a week"), never pushy, never a count of friends
  "still to bring".

### 2. Layer 2 — MyAlárinà Ambassadors (people who sell for us)

**Who.** Anyone 18+ may apply in the app (You › Become an ambassador); the team approves,
pauses or ends ambassadors in the admin dashboard, the same way as recommenders (ADR 0064). Staff
accounts can't be ambassadors (ADR 0040). Good fits: campus reps, church and community leaders,
creators, event hosts, wedding planners.

**What they get.**

- A personal code and link (e.g. `myalarina.com/a/TOLU`). The code can be entered at sign-up or
  at checkout on the web.
- The buyer gets `AMBASSADOR_DISCOUNT_PCT` (20%) off their **first** Plus period on the web.
- The ambassador earns `AMBASSADOR_COMMISSION_PCT` (25%) of every Plus payment from people
  attributed to them, for `AMBASSADOR_COMMISSION_MONTHS` (12) from each person's first payment.
  Store payments count at their net value after the store's share.
- Optional tier bonus: a higher rate past `AMBASSADOR_TIER_THRESHOLD` (50) paying members in a
  rolling 90 days.
- A kit of shareable cards in the app's style (no member photos, no real people) and a monthly
  leaderboard of ambassadors who agree to appear on it.

**Attribution.** One attribution per account, made at sign-up (link or code) or at the first
web checkout (code), whichever comes first. A member's own invite link (Layer 1) and an
ambassador code can't both apply: the ambassador code wins if both are present, and Layer 1 then
doesn't pay for that person.

**What ambassadors never earn from.**

- **Vouches.** No commission on members the ambassador vouched for themselves (a place in their
  circle or an accepted recommendation, ADR 0064). This stops an ambassador who is also a
  recommender from vouching for people to earn from them.
- **Sign-ups, setups, likes or matches.** Only Plus payments.
- **Their own accounts** or accounts that share their payment card, device or bank account.

### 3. What ambassadors can see

- Their dashboard shows counts only: link opens, sign-ups, paying members, earnings by month.
- A count under 5 shows as "1–4", as in Plus week-in-numbers. Earnings show as a monthly total,
  never per payment.
- Never names, photos, email addresses, ages, whether someone is single or a recommender, or who
  paid. The admin dashboard follows the same rules for ambassador reports, plus the audit trail
  of ADR 0062.
- A person who used a code can see it in You › Plus ("Code TOLU applied to your first month")
  and nothing more about the ambassador.

### 4. Payouts

- Monthly, by **Paystack Transfers** to a Nigerian bank account the ambassador adds themselves.
- **Identity before the first payout:** a verified ID (ADR 0047) whose name matches the bank
  account name as Paystack resolves it. Under `VOUCHED_LAUNCH`, before Dojah is live, earnings
  build up and wait.
- Commissions are **held `AMBASSADOR_HOLD_DAYS` (30)**, then become payable. Refunds,
  chargebacks and store revocations during the hold cancel them; after a payout they are taken
  from the next one.
- Minimum payout `AMBASSADOR_MIN_PAYOUT` (₦5,000); smaller amounts roll over.
- Bank details are stored with field encryption (ADR 0050), never logged, and shown back masked.
  Only the ambassador types them; staff never enter or see them in full.
- Any tax withholding follows the lawyer's advice and appears on the ambassador's monthly
  statement.

### 5. Fraud controls

- Rewards and commissions follow events that cost something real: a qualified friend (vouched or
  approved, 7+ days) or a cleared Plus payment.
- Caps (Layer 1), holds and clawbacks (Layer 2).
- Same device, payment card or bank account as the referrer: no reward, flagged to the team.
- The team can pause an ambassador and freeze unpaid commissions, with a reason kept on the
  record, as with recommender pauses.
- Paying someone to sign up, fake accounts, or promising matches ("I'll get you a wife") ends the
  ambassadorship and forfeits unpaid commissions. Ambassador terms say so.

### 6. Store rules

- iPhone and Android purchases go through the stores (ADR 0065 §7). Ambassador discounts there
  use the stores' own offer codes when added; until then the discount applies only to web
  purchases through Paystack.
- The app never points people to cheaper web prices where store rules forbid it.
- Plus days given as Layer 1 rewards are a free entitlement on our server, not a store purchase.

### 7. Not chosen

- **Paying per sign-up or per vouch.** Pays for fake accounts and empties vouches of meaning.
- **Multi-level commissions** (earning from your recruits' recruits). Pyramid-shaped, a
  regulatory risk, and a bad look for a trust product.
- **Public referral counts or badges on profiles.** Ranks people publicly (§3.5).

### 8. Switches and defaults

`REFERRALS_ENABLED` and `AMBASSADORS_ENABLED`, both off by default. `REFERRAL_REWARD_DAYS` (7),
`REFERRAL_REWARDS_PER_YEAR` (8), `AMBASSADOR_DISCOUNT_PCT` (20), `AMBASSADOR_COMMISSION_PCT` (25),
`AMBASSADOR_COMMISSION_MONTHS` (12), `AMBASSADOR_TIER_THRESHOLD` (50), `AMBASSADOR_HOLD_DAYS`
(30), `AMBASSADOR_MIN_PAYOUT` (₦5,000). All changeable without a release.

### 9. Data (sketch, refined when built)

- `referrals`: referred account (unique), referrer account or ambassador, source (invite link,
  friend code, ambassador link, ambassador code), created, qualified, rewarded.
- `ambassadors`: account, code (unique), status (applied, approved, paused, ended), decided by,
  reasons.
- `ambassador_commissions`: ambassador, entitlement/payment it came from, amount, status (held,
  payable, paid, cancelled, clawed back).
- `ambassador_payouts`: ambassador, period, amount, Paystack transfer reference, status.
- `PlusSource` gains `REFERRAL`.

### 10. Measuring it

With the small-number suppression of ADR 0018: referred sign-ups, the share who qualify, Plus
conversion of referred versus other members, commission paid against Plus revenue from
ambassadors, and reports about members referred by each ambassador (as the dashboard already
shows per recommender, ADR 0064). If referred members are reported more often, the ambassador is
reviewed.

## Consequences

- Members spread the app because it costs them nothing and rewards both sides; ambassadors sell
  because commission rewards bringing people who stay and pay.
- We pay only out of Plus revenue already received, so this can't lose money per person.
- Vouches stay unpaid, so they keep their meaning.
- New moving parts: attribution, holds, payouts and clawbacks, bank details, and an ambassador
  section in the admin dashboard.
- A known limit: an ambassador who shares their code with only one or two people can still guess
  who paid from a monthly total. The "1–4" ranges and monthly-only earnings reduce this; it is
  stated in the ambassador terms that they must not use it to identify anyone.
- Legal review before switching on: ambassador terms, tax on commissions, consumer-protection
  rules on discounts, and NDPA notices for attribution data.

## Open questions for the product owner (defaults above until answered)

1. Reward size: 7 days of Plus each, and at most 8 a year?
2. Commission: 25% for 12 months, and a 20% first-purchase discount for the buyer?
3. Should ambassadors also earn on store purchases from day one, or web (Paystack) only at first?
4. Keep "no commission on members the ambassador vouched for", or allow it with a lower rate?
5. Build order: Layer 1 first (reuses invite links and Plus entitlements), then ambassadors once
   Dojah is live for payout identity?
