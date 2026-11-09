# ADR 0005 — Staged disclosure for introductions

**Status:** Accepted · **Date:** 2026-11-09

## Decision

Applies to every proposal type (PLATFORM_DISCOVERED, DIRECT_INTRODUCTION, NETWORK_REFERRAL, MULTI_PARTY_INTRODUCTION, PARTICIPANT_REQUESTED).

| Stage                        | Who knows what                                                                                                                                                                                                                                                                                                                         |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **0 — Candidate identified** | Nobody is notified. Private `match_candidates` record with engine version, eligibility snapshot and explainable reasons.                                                                                                                                                                                                               |
| **1 — Anonymous preview**    | Both parties invited **simultaneously and independently**. Each sees plain-language reasons and coarse permitted attributes (age band, broad area, intention, credibility indicators). **No name, photo, employer, nominator or network.** Before approving, each sees an exact preview of what the other will see on mutual approval. |
| **2 — Mutual approval**      | Each party sees only the fields the _other_ party authorised. The conversation opens. Optional "reveal photo later" lets a participant share their photo after chatting.                                                                                                                                                               |

- Response window: 7 days, reminder on day 4.
- **Decline and expiry are presented identically**: "This introduction didn't move forward." No party learns who declined or why.
- Maximum **3 open introductions per participant** at a time.
- Matchmakers/facilitators see only `IN_PROGRESS` or `CLOSED` — never `DECLINED`.
- Every disclosure is recorded as a disclosure event, and consent and blocks are re-checked immediately before revealing anything.
