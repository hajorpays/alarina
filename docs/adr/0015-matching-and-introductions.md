# ADR 0015 — Matching engine, introductions and network referrals

**Status:** Accepted (engine refuses to run until ADR 0002 pairings are configured) · **Date:** 2026-11-10

## Context

Phase 5 delivers every introduction path in CLAUDE.md §6.8–6.10:

- platform-wide discovery across unrelated nomination networks;
- direct friend-to-friend introductions;
- cross-network referrals, including referrals passed through more than one matchmaker;
- requests from a participant to a trusted matchmaker.

Rules that were already fixed:

- **ADR 0002:** no pairing is proposed until `MATCHING_ALLOWED_PAIRINGS` is set.
- **ADR 0003:** the intention matrix.
- **ADR 0005:** staged disclosure, with a single "didn't move forward" ending.
- **ADR 0006:** one referral table.
- **ADR 0007:** VERIFIED identity is required before anyone is introduced.
- **ADR 0013:** the Trusted Circle permission levels.

## Decisions

### Engine (`packages/shared/src/matching.ts`, version `rules-v1`)

**Pure functions, shared and unit-tested.**

`checkEligibility` applies the hard constraints in both directions:

- both people are 18 or over;
- the configured pairing allows them;
- the ADR 0003 intention matrix allows them;
- each person's age range;
- each person's partner areas (a hard rule when set);
- every deal-breaker;
- a same-faith requirement, only when someone marked faith as essential.

`scoreMatch` applies the CLAUDE.md weights (25/25/20/15/10/5), which can be overridden with `MATCH_WEIGHTS`. It returns a 0–1 score, per-dimension scores and tagged plain-language reasons.

**A score never overrides a constraint.** Scores are never shown to anyone. Proposals need `MATCH_MIN_SCORE` (0.55).

**Reasons are disclosure-aware.** Each reason is tagged with the field it reveals. `reasonsFor` shows a reason only where the other person allows that field at the current stage. Values reasons (marriage timing, family involvement) are never shown to participants; they only shape the score.

**Who is ready.** All of the following:

- account and profile active;
- `MATCHMAKING_PARTICIPATION` and `PREFERENCE_PROCESSING` consents;
- identity VERIFIED and not expired;
- available to meet;
- not paused;
- every required answer given.

**Platform discovery** additionally requires the pool status OPTED_IN and the `PLATFORM_DISCOVERY` consent (invariant 9).

**Friend introductions** do not require the discovery opt-in. The participant gave a matchmaker permission to suggest them in their Trusted Circle (ADR 0013), and still approves each introduction.

**A pause stops every kind of introduction.** An expired pause counts as resumed, even before the maintenance job tidies the record up.

### Runtime (`MatchingService`, BullMQ `matching` queue, every `MATCHING_INTERVAL_MINUTES`)

Each run has three steps:

1. **Expire** overdue proposals and referrals.
2. **Activate** queued friend suggestions whose two people are now both known and ready.
3. **Discover.**

Every step is idempotent: a pair advisory lock is taken, and history is re-checked inside the transaction.

**Discovery:**

- evaluates every pair of opted-in, ready people, whoever nominated them (O(n²); fine for the pilot, revisit beyond a few thousand);
- skips blocked pairs and any pair that was ever proposed;
- picks the highest-scoring pairs greedily: at most one new introduction per person per run, and nobody above `MAX_OPEN_INTRODUCTIONS` (3) waiting for answers.

Discovery writes a `match_candidates` row (the stage-0 private candidate) and a `PLATFORM_DISCOVERED` proposal that has no initiator, facilitator or referral. Only counts are audited.

`POST /admin/matching/run` (OPERATIONS_ADMIN or SUPER_ADMIN, audited) runs the same steps on demand.

**`match_scores` is folded into `match_candidates`.** The score, dimensions, reasons, engine version and eligibility snapshot (rule results only, never answers) describe one candidate, so a separate table would duplicate it. Likewise, `introduction_responses` is folded into `introduction_parties`, which carries `response` and `responded_at`. Each person's response is still recorded independently (invariant 5).

### Introduction lifecycle

```
QUEUED ──(both known & ready)──▶ AWAITING_RESPONSES ──(both approve + full re-check)──▶ CONFIRMED
   │                                   │                                  └─(re-check fails)─▶ CANCELLED
   └─(INTRODUCTION_QUEUE_DAYS)─▶ EXPIRED   ├─ DECLINED / EXPIRED (INTRODUCTION_RESPONSE_DAYS) / BLOCKED / WITHDRAWN / CANCELLED
```

**Friend suggestions start as QUEUED**, including suggestions of a nominee who has not joined yet. Nobody is asked until both people have joined, onboarded, been verified and passed the hard constraints. If that never happens, the suggestion expires quietly. A matchmaker's suggestion therefore **cannot be used to test** whether a friend has joined, whether they are eligible, or whether two people were already introduced: a duplicate pair also simply waits and expires.

**Approving:**

- requires the approver to be ready;
- grants `INTRODUCTION_DISCLOSURE`;
- records a PREVIEW disclosure event on first view of the anonymous preview.

When the second person approves, everything is checked again: readiness, both disclosure consents, blocks, eligibility, and the discovery opt-in for platform proposals. Then the proposal is either CONFIRMED with a MUTUAL disclosure event for each direction, or CANCELLED.

**What participants see.** Only `AWAITING_YOU`, `AWAITING_THEM`, `INTRODUCED` and `CLOSED`, and every ending carries the same message.

**A decline looks like silence.** Someone who has already approved keeps seeing `AWAITING_THEM` until the response window ends, so they cannot tell a decline from no answer. The same applies when a final re-check fails.

**What matchmakers see.** Only `IN_PROGRESS` or `CLOSED`. They see the names of the people _they_ put forward; anyone else appears as "Someone from another circle". They can never open, answer or see the introduction itself, and neither can administrators.

**Source line.** Participants see "Suggested by Alárinà" or "Suggested by a friend". If the suggesting matchmaker ticks "show my name", each person sees the name of the matchmaker who put _them_ forward — someone they already know.

**The note.** A suggesting matchmaker's note is shown to both people. Notes are purged 30 days after the proposal closes.

**Blocks.** Blocking closes the introduction, and the pair is never proposed again (`pair_key` history). Unblocking does not re-propose it. A block is labelled with the other person's first name only if they had actually been introduced.

**Withdrawal.** Leaving matchmaking cancels the person's open introductions and revokes referrals about them. Opting out of discovery closes unanswered platform proposals; friend introductions are unaffected.

### Referrals (`network_referrals`, ADR 0006)

**MATCHMAKER_REFERRAL.** A creates a single-use, expiring link (`/r/<token>`, SHA-256 stored, `REFERRAL_TTL_DAYS` = 14) for a friend B. This requires B to have made A a **TRUSTED_MATCHMAKER**, which is what that level's description now promises.

- C opens the link. Before accepting, C sees A's name and note only. After accepting, C sees B's anonymous preview: never B's name, contact or answers.
- B, or A, opening the link sees "invalid" or "your own link".
- C can **suggest** someone from C's own list, **pass it on once** to another matchmaker (MULTI_PARTY_INTRODUCTION; the chain is capped at two hops), or **decline**.
- A sees SENT, OPENED, SUGGESTED or CLOSED, and never who was suggested.

**PARTICIPANT_REQUEST.** B asks one of their own TRUSTED_MATCHMAKERs for help. The matchmaker sees B's name, because B chose to ask, but not B's answers.

**Provenance.** A suggestion made from a referral is a QUEUED proposal of type NETWORK_REFERRAL, MULTI_PARTY_INTRODUCTION or PARTICIPANT_REQUESTED, with these facilitator rows:

- the root referrer as INITIATOR;
- intermediate matchmakers as REFERRING_MATCHMAKER;
- the suggesting matchmaker as FACILITATOR.

Facilitator rows grant no data access. Admins see provenance as opaque ids, roles and timestamps (`GET /admin/introductions`, `GET /admin/network-referrals`, audited).

**Revocation is immediate.**

- Removing a matchmaker from the Trusted Circle, or lowering them below TRUSTED_MATCHMAKER, revokes their open referrals about the participant, including passed-on ones.
- Lowering them below MATCHMAKER also cancels their queued suggestions of that person.

### Limits

- `SUGGESTIONS_PER_DAY` (5) per matchmaker, counting suggestions and referrals together.
- Per-route throttles.

## Consequences

- No introduction can be proposed until counsel signs off on pairings (ADR 0002). The `discover` step returns `PAIRINGS_NOT_CONFIGURED` without evaluating anything.
- Messaging arrives in Phase 6 (ADR 0010). A CONFIRMED introduction will then open a conversation.
- Participant notifications: see ADR 0019, which adds discreet SMS nudges for introductions waiting and confirmed.
- Passing a referral on beyond one hop, and showing a matchmaker's own name to the _other_ person, are deliberately not supported. They would reveal more of someone's network than they chose to share.
