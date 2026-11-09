# Data inventory & retention (living document)

> Engineering record to support NDPA 2023 compliance. **Not legal advice** — retention periods are
> proposals for review by Nigerian counsel before launch.

| Category        | Where                                       | Purpose                                 | Lawful basis (proposed)                | Protection                             | Retention (proposed)                                 |
| --------------- | ------------------------------------------- | --------------------------------------- | -------------------------------------- | -------------------------------------- | ---------------------------------------------------- |
| Phone number    | `users.phone_encrypted`, `users.phone_hash` | Sign-in, account security               | Contract                               | AES-256-GCM; keyed HMAC lookup         | Life of account; deleted on account deletion         |
| OTP challenges  | `otp_challenges`                            | Verify phone possession                 | Contract                               | Code stored as HMAC only; 5-min expiry | Purge after 24 h (job in Phase 2)                    |
| Sessions        | `sessions`                                  | Keep users signed in; device management | Contract                               | Token stored as SHA-256                | Purge 30 days after expiry/revocation                |
| Consent records | `consent_records`                           | Evidence of consent                     | Legal obligation                       | —                                      | Life of account + limitation period (TBC by counsel) |
| Audit logs      | `audit_logs`                                | Security & accountability               | Legitimate interest / legal obligation | Append-only; no PII in metadata        | 24 months (TBC); purge via reviewed runbook only     |
| Preferred name  | `users.preferred_name`                      | Personalisation                         | Contract                               | —                                      | Life of account                                      |

Future categories (nominee contacts, preferences, faith, verification results, messages, reports)
are added here in the same change that introduces them.
