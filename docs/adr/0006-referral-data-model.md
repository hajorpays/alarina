# ADR 0006 — Single referral entity and facilitator model

**Status:** Accepted · **Date:** 2026-11-09

## Context

CLAUDE.md §8 lists both `matchmaking_referrals` and `network_referrals` and asks whether they are distinct domain concepts.

## Decision

They describe the same domain event. Keep a single **`network_referrals`** table: matchmaker A refers participant/nominee B to matchmaker C. Status: `PENDING → EXPLORING → SUGGESTED | DECLINED | REVOKED | EXPIRED`.

- When C suggests D, an `introduction_proposals` row (type NETWORK_REFERRAL) is created and linked to the referral.
- `introduction_facilitators` records every matchmaker involved with a role (`INITIATOR`, `REFERRING_MATCHMAKER`, `FACILITATOR`), so multi-party introductions need no extra tables.
- PLATFORM_DISCOVERED proposals have **no** initiator, facilitator or referral; they reference a `match_candidates` row instead.
- PARTICIPANT_REQUESTED proposals have no initiating matchmaker and are created from a participant's own request.
- A facilitator row grants **no** access to participant data. Access is computed only from explicit disclosure permissions.
