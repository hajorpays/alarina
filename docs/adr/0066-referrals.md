# 0066 — Referrals: bring a friend, both get 2 days of Plus

Status: Accepted (product owner, 2026-12-18: "keep it very simple for now", "2 days is fine",
"yes build it").

## Context

The product owner wants members to spread MyAlárinà. Friends already come in through invite links,
circle links and friend codes (ADR 0045, 0041, 0056), and Plus is the paid tier (ADR 0065). The
simplest reward uses both and adds no money flows.

## Decision

1. **No new code to share and nothing new recorded at sign-up.** Whoever someone becomes friends
   with within 48 hours of joining (through an invite link, a circle link or a friend code) brought
   them in. If there are several, the earliest friend who joined before them counts.
2. **When the friend has been set up for 7 days, both get 2 days of Plus** (`REFERRAL_REWARD_DAYS`,
   owner 2026-12-18), as the entitlement source `REFERRAL`. "Set up" means they gave their
   relationship status in setup (ADR 0048) at least 7 days ago; staff, hosted profiles (ADR 0055)
   and the review world (ADR 0060) never count.
3. **A limit for the referrer only:** at most `REFERRAL_REWARDS_PER_YEAR` (8) rewards in any 365
   days. The friend always gets theirs.
4. **No names, weekly.** Rewards go out only on Mondays (Lagos), in one batch, so the timing never
   points to one person. The app shows them on the Plus screen as "For bringing friends", never
   who it was or whether they are single.
5. **Never swallowed:** a reward starts when any Plus they already have ends.
6. **Rewards only, never money, and vouching earns nothing** (ADR 0064 keeps its meaning).
7. **Only while the paywall is on.** Before that nothing is given; friends set up in the last 180
   days are rewarded on the first Monday after it's switched on. Off by default
   (`REFERRALS_ENABLED`); with `PLUS_FOR_EVERYONE` there is nothing to give.
8. The offer appears on Add a Friend › Not on it yet, on "Send a private link": "You both get 2
   days of Plus", only while referrals are on (`GET /plus` returns `referralDays`, 0 when off).

## Later, not now

Paid ambassadors who earn a share of Plus payments. A separate record will cover them if wanted.

## Consequences

- Small: one service (`ReferralsService`), run with the 15-minute maintenance job, and one
  entitlement source. No table, because the friendship already says who brought whom.
- Costs nothing in cash; rewards are Plus time.
- Someone could reward themselves with a second account they set up and keep for a week. The
  reward is small (2 days), the referrer limit caps it, and there is no reliable per-device signal
  to check yet, so this is accepted for now.
- A friendship removed before the Monday batch means no reward for that friend.
