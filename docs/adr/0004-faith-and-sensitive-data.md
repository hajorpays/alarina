# ADR 0004 — Faith, values and sensitive data

**Status:** Accepted · **Date:** 2026-11-09

## Decision

**Faith — optional and separately consented (consent type `SENSITIVE_DATA_FAITH`).**

- `faith`: CHRISTIAN, MUSLIM, TRADITIONAL, OTHER, PREFER_NOT_TO_SAY.
- `partnerFaithImportance`: ESSENTIAL (hard filter — same faith required), PREFERRED (adds to the values score), NOT_IMPORTANT (unused).
- Encrypted at rest, never visible to matchmakers, and disclosed to a matched person only with explicit disclosure permission. Withdrawing the consent deletes the stored answers.

**Ethnicity/tribe — not collected in the MVP.** Family-expectation questions are used instead (e.g. family involvement in partner choice; openness to inter-cultural marriage).

**Genotype — superseded by [ADR 0038](0038-genotype-matching-rule.md):** asked, separately consented, never shown, used only as a hidden matching rule. Other health data is still not collected.

**Lifestyle** (children, smoking, drinking, relocation) is collected as ordinary preferences; any may be marked as a deal-breaker (hard filter).

## Rationale

NDPA 2023 treats religious belief and health data as sensitive personal data requiring explicit consent and a clear purpose. Faith has a demonstrable, user-controlled matching purpose; ethnicity and genotype do not justify the risk at MVP stage.
