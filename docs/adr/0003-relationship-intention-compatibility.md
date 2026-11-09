# ADR 0003 — Relationship-intention compatibility matrix

**Status:** Accepted · **Date:** 2026-11-09

## Decision

Intentions: `MARRIAGE_ORIENTED`, `SERIOUS_RELATIONSHIP`, `OPEN_TO_EXPLORING`.

Participants may additionally tick two explicit openness flags:

- `openToMarriage` (meaningful when intention is SERIOUS_RELATIONSHIP)
- `openToSerious` (meaningful when intention is OPEN_TO_EXPLORING)

|               |    Marriage    |                   Serious                    |                   Exploring                   |
| ------------- | :------------: | :------------------------------------------: | :-------------------------------------------: |
| **Marriage**  |       ✅       | ✅ if the Serious party has `openToMarriage` |                      ❌                       |
| **Serious**   | ✅ (same rule) |                      ✅                      | ✅ if the Exploring party has `openToSerious` |
| **Exploring** |       ❌       |                ✅ (same rule)                |                      ✅                       |

This matrix is a **hard eligibility constraint**. Separately, a _marriage timeline_ answer (`WITHIN_1_2_YEARS`, `WITHIN_2_4_YEARS`, `NO_FIXED_TIMELINE`, `UNSURE_ABOUT_MARRIAGE`) contributes to the 25% "values and long-term expectations" score, not to eligibility.

Intentions are never inferred — only the participant's own explicit, updateable selection is used. Any change triggers eligibility re-evaluation.

The matrix is implemented once in `packages/shared` (`areIntentionsCompatible`) and unit-tested.
