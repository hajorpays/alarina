# Lagos pilot readiness review

**Date:** 2026-11-10 · **Against:** CLAUDE.md §19 · **Verdict: not ready to open.** The product is built and tested end to end with mock providers. The remaining blockers are external decisions, provider accounts, staging and people.

## §19 checklist

| #   | Success criterion                                                   | Status | Evidence / note                                                                                                                                          |
| --- | ------------------------------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | A matchmaker can register and nominate a friend                     | ✅     | `nominations.e2e`                                                                                                                                        |
| 2   | A nominee can privately accept or decline                           | ✅     | `nominations.e2e`. Delivery is a WhatsApp-shared link (ADR 0009); SMS invitations wait for Termii                                                        |
| 3   | No active participant profile without consent                       | ✅     | `participants.e2e`                                                                                                                                       |
| 4   | Private onboarding and preference/consent management                | ✅     | `participants.e2e`, privacy page                                                                                                                         |
| 5   | Identity verification status can be managed                         | ⚠️     | Workflow and reviewer queue done (`trust.e2e`). **Smile ID adapter blocked on account**; mock only                                                       |
| 6   | Consent-based recommendations                                       | ✅     | `trust.e2e`                                                                                                                                              |
| 7   | Trusted matchmaker management                                       | ✅     | `participants.e2e`                                                                                                                                       |
| 8   | Direct introduction between two friends                             | ✅     | `introductions.e2e`                                                                                                                                      |
| 9   | Referral through another matchmaker's network                       | ✅     | `introductions.e2e`                                                                                                                                      |
| 10  | Second matchmaker suggests from their network without exposing data | ✅     | `introductions.e2e`                                                                                                                                      |
| 11  | Both participants independently consent and approve                 | ✅     | `introductions.e2e`, `platform.e2e`                                                                                                                      |
| 12  | Multiple facilitators and provenance handled securely               | ✅     | `introductions.e2e`                                                                                                                                      |
| 13  | Approved information disclosed according to permissions             | ✅     | `introductions.e2e` (staged disclosure, ADR 0005)                                                                                                        |
| 14  | Messaging only after mutual approval                                | ✅     | `safety.e2e`, `realtime.e2e`                                                                                                                             |
| 15  | Block and report                                                    | ✅     | `safety.e2e`                                                                                                                                             |
| 16  | Safety administration with least privilege                          | ✅     | `safety.e2e` (purpose-coded case views, self-review blocked)                                                                                             |
| 17  | Sensitive data protected; retention documented                      | ⚠️     | `security-controls.md`, `data-inventory.md`. **Retention periods await counsel**                                                                         |
| 18  | Analytics measure acquisition, referral and introduction funnels    | ✅     | `analytics.e2e`; `docs/operations/analytics.md`. Spend is NOT_TRACKED; feedback is counted (ADR 0020)                                                    |
| 19  | Core workflows have automated tests                                 | ✅     | 12 e2e suites (203 tests), API unit 32, shared 89, web 6                                                                                                 |
| 20  | Deployed and monitored reliably                                     | ⚠️     | Dockerfiles, health and readiness, Prometheus metrics, alert rules, runbooks, restore replay. **Not yet deployed to staging; restore drill not yet run** |

## Blockers (must close before the first real member)

1. **ADR 0002 introduction pairings: product owner plus counsel.**
   - `MATCHING_ALLOWED_PAIRINGS` is unset, so the matching engine and the gender step stay off.
   - Without it, there are no platform-discovered introductions. Friend-made introductions still need the engine's eligibility check.
2. **Provider accounts (ADR 0008):**
   - Termii, for OTP sign-in, with sender-ID approval;
   - Smile ID, for NIN verification, plus its signed callback route;
   - Railway Pro project in EU West (ADR 0059), with the four written confirmations it lists.

   Staging refuses to start with mocks, by design.

3. ~~Notifications for people who are not in the app~~. **Built (ADR 0019).** They send once Termii (blocker 2) is live.
4. **Counsel review:**
   - the DPIA (`compliance/dpia-draft.md`);
   - retention periods;
   - the nominee lawful basis;
   - cross-border transfers;
   - terms and privacy notice text (`TERMS_VERSION` and `PRIVACY_POLICY_VERSION` are still `2026-11-draft`);
   - the breach procedure.
5. **Staging deployment**, followed by:
   - a load test on staging with about 2,000 fictional participants;
   - an external penetration test (`security-controls.md` gaps 1–2);
   - the first restore drill (`operations/restore.md`).
6. **People:** named on-call rota, DPO, safety reviewers and support agents (`operations/incident-response.md`), and reviewer training on the safety console.

## Should-do before or early in the pilot

- ~~`pnpm audit` and secret scanning in CI~~ (done; first CI run pending). ~~Admin step-up re-authentication~~ (ADR 0020).
- ~~Appeal form for suspensions~~ and ~~support sign-out~~ (ADR 0020). Open question: should removal from matching be told to the member and be appealable?
- A browser check of the realtime thread and analytics dashboard on real phones (Android Chrome, iOS Safari). The automated tests cover the server and the proxy, but not mobile browsers.
- ~~Feedback channel~~ (ADR 0020): topic and rating only, shown in analytics with suppression.
- ~~Pause switches~~ for incidents and ~~re-verification reminders~~ (ADR 0020).

## Deliberately deferred (§17)

Optional photos (needs private storage and scanning), premium, payments, events, push notifications, machine-learning matching, multi-city.
