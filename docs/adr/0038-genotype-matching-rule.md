# ADR 0038 — Genotype as a hidden matching rule

**Status:** Accepted · **Date:** 2026-12-04 · **Supersedes:** the genotype line of ADR 0004

## Decision

The product owner asked for genotype to be part of matching. It is asked of every single during setup, but it is never displayed.

- **Values:** AA, AS, AC, SS, SC, or "I don't know yet" (`UNKNOWN`).
- **Consent and storage:** the answer has its own explicit consent, `SENSITIVE_DATA_GENOTYPE`. It is stored encrypted in `participant_preferences.genotype_encrypted`.
- **Withdrawal:** withdrawing the consent (`DELETE /participants/me/genotype`) deletes the answer. Leaving matchmaking also deletes it, because the preferences row is removed.
- **The rule:** two people can see each other unless both may carry a sickle-cell or C trait.
  - Possible carriers are AS, AC, SS, SC, unknown and no answer.
  - AA can meet anyone.
  - So AS never sees AS or SS.
  - `genotypesCompatible` in `packages/shared/src/participant.ts` is a hard constraint in `checkEligibility`, applied both ways.
- **Where the rule applies:** every place one single can find another goes through that check:
  - Discover: circles and open singles;
  - Spotlight and "Interested";
  - matches and introductions.
- **Gaps closed:**
  - Photo access through a circle pass, circle browsing or a pending "Interested" also checks genotype (`MatchingService.genotypeFits`).
  - Circle preview faces and the "Interested in you" list are filtered by eligibility.
- **Exempt paths:** a coordinator's view of their own members, a friend's "share with friends", and an existing match are not affected. These are people who already know each other.
- **Never shown:** genotype is never on a card, never in disclosure previews, never visible to friends, coordinators or staff, and never in analytics or audit metadata. The owner can see and change their own answer in You → Genotype (private), and it is part of their own data copy.
- **Not required:** "Skip" is offered. A skipped answer counts as unknown, so the person sees AA only. This keeps consent freely given.

## Privacy risk accepted, and the mitigations

Hiding a person reveals something about them. A carrier who notices that someone they know is missing from a circle could guess that person is also a possible carrier.

Mitigations:
- Many other hard rules also hide people (age ranges, intentions, deal-breakers, location, gender pairing, earlier introductions, "show me in circle", blocks), so an absence never points to genotype alone.
- Counts the companion gives (ADR 0039) only include people the viewer could see, so totals never disagree with what is shown.
- Member-count bands on circles are coarse.

This is health data under NDPA 2023. A legal review of this processing is required before public launch (§11).

## Rationale

Sickle-cell disease is a major concern in Nigeria. Pre-marital genotype awareness is common, and the product owner judged that preventing these pairings outweighs the residual inference risk. Keeping the rule silent avoids exposing anyone's status.
