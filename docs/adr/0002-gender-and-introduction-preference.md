# ADR 0002 — Gender and introduction-preference fields

**Status:** Accepted — _permitted pilot combinations pending Nigerian legal advice_ · **Date:** 2026-11-09

## Context

The matching engine needs to know who each participant is and whom they wish to be introduced to. Nigeria's Same Sex Marriage (Prohibition) Act 2014 criminalises same-sex relationships; any stored record implying a same-sex preference creates serious extortion/prosecution risk for users if breached. Entrapment and extortion via dating apps is a documented harm in Nigeria.

## Decision

- Collect exactly two matching fields: `gender` ("I am a") and `seekingGender` ("I'd like to be introduced to"). **No separate sexual-orientation field.**
- Model both as generic enums so the schema is market-neutral.
- The permitted (`gender`, `seekingGender`) combinations per market are **configuration** (`MATCHING_ALLOWED_PAIRINGS`), decided by the product owner after Nigerian legal advice. Until set, the onboarding step for these fields does not ship (Phase 3) and the matching engine refuses to run (Phase 5).
- Both fields are **sensitive**: application-level encrypted at rest, never returned to matchmakers/facilitators, and never exposed in analytics segments that could identify a group.

## Consequences

- The legal review brief must include this item explicitly.
- Product-owner action is required before Phase 3 ships these fields.

> 2026-12-21: the product owner set `MATCHING_ALLOWED_PAIRINGS=WOMAN:MAN,MAN:WOMAN` on the live service (it had been empty there, so nobody could be paired; local dev already had it).
