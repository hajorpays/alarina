# Data Protection Impact Assessment — DRAFT

> **Status:** engineering draft prepared for Nigerian privacy counsel and the DPO. It is **not legal advice** and has not been reviewed.
>
> Counsel should confirm:
>
> - lawful bases;
> - whether NDPA s.28 (DPIA) and NDPC guidance require filing or consultation;
> - cross-border transfer safeguards;
> - retention periods;
> - the breach procedure (`docs/operations/incident-response.md`).

## 1. The processing

MyAlárinà is a private, invitation-led matchmaking service for adults in Lagos.

- Friends (matchmakers) nominate people.
- Nominees decide for themselves whether to join.
- A rules-based engine suggests compatible participants.
- Introductions happen only after both people approve.

The data processed is listed per category, with purpose, basis, protection and retention, in `data-inventory.md`.

**Why a DPIA is appropriate:**

- relationship and romantic-intention data;
- optional faith data, a special category (ADR 0004);
- identity verification through a third party (ADR 0007, 0014);
- data about non-members (nominees) supplied by third parties;
- a matching engine that makes automated suggestions;
- a pilot population that may include people in sensitive social situations.

## 2. Necessity and proportionality

| Principle          | How the design meets it                                                                                                                                                                   |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Purpose limitation | Each data category has one stated purpose (data inventory). Analytics reuse only aggregates (ADR 0018)                                                                                    |
| Minimisation       | A nomination is first name, phone and relationship only. There is no ethnicity or genotype (ADR 0004), no photo requirement, and no document images (provider returns a result reference) |
| Consent            | Separate, versioned consents for each purpose (§6.3), revocable. Faith and messaging are separately consented. Marketing is separate and optional                                         |
| Accuracy           | Members edit their own data; correction requests go to a support queue                                                                                                                    |
| Storage limitation | Automated purges (OTP 24 h, sessions, closed-conversation messages 90 d, reports 365 d, tombstones 365 d), all proposed, awaiting counsel                                                 |
| Rights             | Self-serve export, deletion and consent withdrawal; correction and objection requests through the support queue                                                                           |
| Security           | `security-controls.md`                                                                                                                                                                    |

## 3. Risks to individuals

| #   | Risk                                                                                              | Likelihood / severity (before) | Mitigations in place                                                                                                                                                                                                                                                                                                        | Residual                                                                                                       |
| --- | ------------------------------------------------------------------------------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| R1  | **Outing**: someone learns a person is seeking a partner (family, employer, ex-partner)           | Possible / severe              | No directory or browsing. Invitations reveal nothing to third parties. Discreet SMS and notification wording. Nominator never learns acceptance or decline unless permitted. Candidate identity hidden until mutual approval (ADR 0005). Presence and typing only between the two people in an open conversation (ADR 0017) | Low–medium (a nominator knows they nominated)                                                                  |
| R2  | **Rejection exposure**: a person learns who declined them                                         | Possible / moderate            | Declines are never attributed. Proposals close neutrally. Analytics have no per-person rows                                                                                                                                                                                                                                 | Low                                                                                                            |
| R3  | **Nominee data processed without consent**                                                        | Likely / moderate              | Nominee data limited to the minimum. No account until the nominee accepts. Contact limits and suppression on decline (ADR 0009). Nominations purged on expiry                                                                                                                                                               | Medium: lawful basis for the nominee's phone number before acceptance **needs counsel** (legitimate interest?) |
| R4  | **Harassment or romance fraud** through introductions                                             | Possible / severe              | ID verification before entering the pool. Mutual approval. Blocking. Reports with evidence. Safety review that can suspend. Text-only messaging. Rate limits                                                                                                                                                                | Medium: verification is not proof of character (§3.4); members are told so                                     |
| R5  | **Special-category data (faith) misuse**                                                          | Unlikely / severe              | Optional, separately consented, used only as a stated matching preference, never aggregated (ADR 0004)                                                                                                                                                                                                                      | Low                                                                                                            |
| R6  | **Automated matching unfairness or opacity**                                                      | Possible / moderate            | Transparent rules and weights. Hard constraints come from the member's own stated preferences. Explanations shown. No inferred characteristics. Humans approve every introduction                                                                                                                                           | Low. Gender pairings pending (R9)                                                                              |
| R7  | **Breach of the database or backups**                                                             | Unlikely / severe              | Field-level AES-GCM for phones, messages and evidence. Railway Postgres on the private network (encryption at rest to confirm with Railway, ADR 0059). Least-privilege admin. Audit. Incident runbook with 72 h NDPC notification                                                                                                                                                                            | Low–medium                                                                                                     |
| R8  | **Cross-border transfer** (Railway EU West, Dojah, Brevo)                                       | Certain / moderate             | Vendor DPAs, region choice (ADR 0008)                                                                                                                                                                                                                                                                                       | **Needs counsel** on NDPA transfer conditions                                                                  |
| R9  | **Introduction-preference categories** (ADR 0002): legal exposure for pairings under Nigerian law | —                              | Pairings are configuration, unset by default, and the engine will not run without them                                                                                                                                                                                                                                      | **Product and legal decision outstanding**                                                                     |
| R10 | **Staff access to private data**                                                                  | Possible / severe              | Admins cannot read conversations. Report evidence only through a purpose-coded, audited case view. Self-review blocked. Analysts see aggregates only                                                                                                                                                                        | Low                                                                                                            |
| R11 | **Restored backup resurrects deleted accounts**                                                   | Possible / moderate            | Deletion ledger plus idempotent replay (`docs/operations/restore.md`)                                                                                                                                                                                                                                                       | Low, if the runbook is followed                                                                                |

## 4. Open questions for counsel

1. Lawful basis for nominee contact data before acceptance (R3), and the wording of the invitation notice.
2. Whether relationship intention counts as "sensitive" under NDPA or NDPC guidance, beyond faith.
3. Retention periods: audit logs (24 months proposed), consent evidence, safety reports (365 days proposed), deletion tombstones.
4. Cross-border transfer mechanism for each vendor; Railway has no African region, so hosting in EU West (Amsterdam) is itself a transfer (ADR 0059).
5. Whether this DPIA must be filed with or submitted to the NDPC, and the DPO registration and audit obligations for a data controller of this size.
6. Pilot pairings under ADR 0002.
7. Age assurance relying on NIN-based verification (ADR 0007).

## 5. Sign-off

| Role          | Name | Decision | Date |
| ------------- | ---- | -------- | ---- |
| DPO           |      |          |      |
| Counsel       |      |          |      |
| Product owner |      |          |      |
