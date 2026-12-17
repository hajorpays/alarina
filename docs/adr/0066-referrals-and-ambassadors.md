# 0066 — Referrals: bring a friend, both get 2 days of Plus

Status: Proposed (product owner, 2026-12-18: "keep it very simple for now"). Nothing here is built yet.

## Context

The product owner wants members to spread MyAlárinà. Friends already come in through invite links
and friend codes (ADR 0045, 0041, 0056), and Plus is the paid tier (ADR 0065). The simplest reward
uses both and adds no money flows.

## Decision

1. **No new code to share.** A member's existing invite link or friend-code link is their referral
   link. The link that creates an account is recorded once, at sign-up, and never changes.
2. **When the friend has been set up for 7 days, both get 2 days of Plus** (`REFERRAL_REWARD_DAYS`, owner 2026-12-18),
   as a new entitlement source `REFERRAL`. Up to `REFERRAL_REWARDS_PER_YEAR` (8) per member.
3. **No names.** The reward says "You've earned 2 more days of Plus for bringing friends", and it
   arrives in a weekly batch, so it never points to one person or says whether they are single.
4. **Rewards only, never money or vouches.** Vouching earns nothing (ADR 0064 keeps its meaning).
5. While `PAYWALL_ENABLED` is off, rewards are saved and become Plus days when it's switched on.
6. Switched off by default (`REFERRALS_ENABLED`).

## Later, not now

Paid ambassadors who earn a share of Plus payments. A separate record will cover them if wanted.

## Consequences

- Small to build: a referral record per account, a weekly job and one entitlement source.
- Costs nothing in cash; rewards are Plus time.
- A same-device check stops someone rewarding themselves with a second account.
