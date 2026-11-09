# ADR 0009 — Invitation delivery and contact limits

**Status:** Accepted · **Date:** 2026-11-09

## Delivery

- Default: the matchmaker shares a secure invitation link **personally via WhatsApp** (`wa.me` share). Platform SMS delivery is optional.
- Accepting requires **OTP verification of the phone number the matchmaker entered**, so possessing the link alone cannot accept on someone's behalf.
- Token: 32 random bytes, base64url; stored only as a SHA-256 hash; single use; expiring.

## Limits (configurable defaults)

| Rule                                              | Default                                                                        |
| ------------------------------------------------- | ------------------------------------------------------------------------------ |
| Invitation expiry                                 | 14 days                                                                        |
| Resend                                            | One, no earlier than 3 days after the first send                               |
| Nominations per matchmaker                        | 5/day, 20/month                                                                |
| Invitations to the same contact (all matchmakers) | 3 per rolling 90 days                                                          |
| After a decline                                   | No new invitation to that contact for 180 days                                 |
| "Don't contact me again"                          | Permanent suppression, stored as a keyed hash (HMAC) of the normalised contact |
| Introduction response window                      | 7 days, reminder on day 4                                                      |
| Network referral response window                  | 14 days                                                                        |
| Previously declined pair                          | Never re-proposed by the platform or a matchmaker                              |

## Nominator visibility

The nominator sees `DELIVERED` → `RESPONDED` only — never accepted vs declined — unless the nominee opts in to "Let [name] know I joined" (default **off**). Nomination responses never reveal whether the contact already has an account.
