# ADR 0021 — Nationwide location: state plus optional city

**Status:** Accepted · **Date:** 2026-11-10 · Supersedes the Lagos-only `LagosArea` model from Phase 3

## Context

The product owner confirmed that Alárinà serves people **across Nigeria**, not only Lagos. Location was a Postgres enum of 8 broad Lagos areas (`LagosArea`). It was used for:

- the participant's own area;
- partner-area preferences;
- the matching engine's geography dimension (10% weight) and its "You're both in …" reason;
- disclosure ("Your area of Lagos");
- the analytics breakdown.

Someone in Abuja or Kano could not finish onboarding.

## Decisions

- **Location is a state plus an optional broad city or area.**
  - `participant_profiles.state` holds the `NigerianState` enum (36 states + FCT).
  - `participant_profiles.area` is now `TEXT` holding a `CITIES` key from `@alarina/shared`. The API checks it with `IsIn`.
  - A city implies its state. Sending a state with no city means "elsewhere in that state".
  - A city that doesn't belong to the state sent is refused with `422`.
  - City options stay broad: capitals and major cities, plus Lagos and Abuja districts. Never an address, so a location can't pinpoint anyone.
- **The original 8 Lagos keys are kept unchanged as cities in Lagos State**, so no stored value changes meaning.
- **Partner preferences:**
  - `partner_states` is a list of `NigerianState`; empty means anywhere in Nigeria.
  - `partner_areas` is a list of city keys.
  - Each city narrows only its own state (`locationAccepted`). For example, Lekki under Lagos plus nothing under Ogun means Lekki in Lagos, or anywhere in Ogun.
  - Both are firm rules, checked in both directions, as before.
- **Matching (`rules-v2`):**
  - Geography scores 1 for the same city, 0.75 for the same state and 0.25 for different states. The 10% weight is unchanged.
  - The reason names the shared city or state.
- **Disclosure:** field `AREA` keeps its key. Its label is now "Your state and city", and the preview reads "Location: Yaba, Surulere & Ebute Metta, Lagos" or "Kano".
- **Analytics:** `participation.byArea` becomes `byState`, with the same small-cell suppression.

## Migration (`20261110220000_nationwide_location`)

- Creates `NigerianState`.
- Adds `state` and sets it to `LAGOS` wherever an area exists.
- Converts `area` and `partner_areas` to text.
- Drops `LagosArea`.
- **Existing preferences get `partner_states = {LAGOS}`.** People joined when introductions were Lagos-only. Widening them to the whole country without their say would silently change who they could meet (CLAUDE.md §3.2, §6.8). They can widen it themselves in "Who you'd like to meet".

## Consequences

- Onboarding asks for the state, then an optional city.
- The partner step offers states, then optional cities for each chosen state.
- The city list is curated and incomplete. Adding a city is a code change in `packages/shared/src/location.ts` only; no migration is needed, because the column is text. Removing or renaming a key would need a data migration.
- Nigeria uses one time zone (WAT), so quiet hours and day boundaries (`Africa/Lagos`) are still correct nationwide.
- Analytics and pilot docs still describe "the Lagos pilot" wherever the launch city is meant. Marketing copy now says "across Nigeria".
