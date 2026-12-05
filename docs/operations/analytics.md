# Pilot analytics — metric definitions

Source: `apps/api/src/analytics/analytics.service.ts` · Policy: ADR 0018 · Screen: `/analytics` (ANALYST, SUPER_ADMIN).

How the numbers work:

- **Window:** UTC days, `from` to `to` inclusive. A metric counts the event whose timestamp is named below.
- **Status:**
  - `OK`.
  - `NO_DATA`: the platform tracks it, but nothing happened in the window, or a rate has no denominator.
  - `NOT_TRACKED`: there is no source. This is not zero.
- **Suppression:** breakdown cells below 5 show as "<5". If exactly one cell is hidden, the next smallest is hidden too.

## Acquisition

| Metric                            | Definition                                                                                                                                   | Hypothesis |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Matchmakers recruited             | Accounts created in the window, not deleted, that have ever nominated, initiated an introduction or referred to another matchmaker           | —          |
| Repeat matchmakers                | Of people who took a matchmaker action in the window (nomination, initiated introduction, matchmaker referral), the share who took 2 or more | 30%+       |
| Nominations                       | Nominations created in the window                                                                                                            | —          |
| Invitation acceptance             | Invitations created in the window: accepted ÷ (accepted + declined + expired). Pending invitations are excluded                              | 35–45%     |
| Network referrals                 | Matchmaker-to-matchmaker referrals sent in the window                                                                                        | —          |
| Referral acceptance               | Of those referrals: explored or suggested ÷ (explored + suggested + declined + expired)                                                      | —          |
| Marketing spend, acquisition cost | **NOT_TRACKED**. The platform holds no spend data                                                                                            | —          |

## Participation

| Metric                                 | Definition                                                                                                                       | Hypothesis |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Onboarding completion after acceptance | Invitations accepted in the window whose accepting person has since activated participation ÷ invitations accepted in the window | 70%+       |
| Active eligible participants           | People the matching engine would consider now: active consent, opted into the pool, available, verified, complete preferences    | —          |
| By age band / area / intention         | The same people, grouped. Suppressed below 5                                                                                     | —          |

## Trust

| Metric                    | Definition                                                                                                       |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Verifications started     | Verification records started in the window                                                                       |
| Verification completion   | People who activated participation in the window and hold a VERIFIED record ÷ people who activated in the window |
| Recommendations submitted | Recommendations created in the window                                                                            |
| Recommendation acceptance | Accepted (including later revoked) ÷ (accepted + revoked + declined)                                             |

## Introductions

| Metric                               | Definition                                                                                                                                     | Hypothesis |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Participants offered an introduction | Active eligible participants who are a party to a proposal activated in the window ÷ active eligible participants                              | 50%+       |
| Platform candidates generated        | Matching-engine candidates created in the window                                                                                               | —          |
| … across networks                    | Of those, pairs with different nominators, or where either person registered independently                                                     | —          |
| Offered, by type                     | Proposals activated in the window: direct, network referral, multi-party, platform-discovered, participant-requested, each reported separately | —          |
| Mutual approval, by type and overall | Of those proposals now resolved: confirmed ÷ (confirmed + declined + expired + withdrawn + cancelled + blocked). Open proposals are excluded   | 20–30%+    |
| Time to first introduction           | Median days from activating participation to the first proposal offered to that person, for people who activated in the window                 | —          |
| Conversations opened                 | Conversations created in the window, one per confirmed introduction                                                                            | —          |

## Safety

| Metric              | Definition                                                                                                                 |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Reports             | Reports filed in the window                                                                                                |
| Reports by category | The same reports, grouped. Suppressed below 5                                                                              |
| Safety actions      | Safety incidents in the window that removed someone from matching or suspended them                                        |
| User feedback       | Ratings submitted in the window and their 1–5 distribution (suppressed below 5). Topic and rating only, no text (ADR 0020) |

## What is deliberately absent

- No per-person rows, ids, names or contact details.
- No who-declined data.
- No conversation content or counts per conversation.
- No faith or values breakdowns. ADR 0004 data is never aggregated here.
- No page-view or click analytics.
