# Incident response and personal-data breach runbook

> **Draft for counsel review.** It reflects the Nigeria Data Protection Act 2023 (NDPA) as we understand it:
>
> - s.40: notify the NDPC within **72 hours** of becoming aware of a breach likely to risk individuals' rights and freedoms;
> - notify affected people **without undue delay** where the risk is high.
>
> Confirm the thresholds, the NDPC channel and the Data Protection Officer arrangements with Nigerian counsel before the pilot.

## Roles (fill in before launch)

| Role                    | Person / backup | Contact (in the on-call tool, not here) |
| ----------------------- | --------------- | --------------------------------------- |
| Incident lead (on-call) | _TBD_           | _on-call rota_                          |
| Data Protection Officer | _TBD_           |                                         |
| Product owner           | _TBD_           |                                         |
| Legal counsel           | _TBD_           |                                         |
| Communications          | _TBD_           |                                         |

**On-call:**

- One primary and one secondary engineer for each week of the pilot.
- `page` alerts (`monitoring.md`) must be acknowledged within 15 minutes, 24/7.
- `ticket` alerts are handled on the next business day.

## Severity

| Sev | Examples                                                                                                                           | Response                      |
| --- | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| 1   | Any confirmed or suspected **personal-data breach**; one member seeing another's private data; mass account takeover; sign-in down | All hands; breach track below |
| 2   | Introductions, messaging or invitations broken for many; SMS provider down; dead-letter jobs growing                               | Incident lead + one engineer  |
| 3   | Degraded performance, single-feature bug, no data exposure                                                                         | Normal ticket                 |

**Treat it as a breach until shown otherwise** if any of these may have happened:

- a participant's participation, preferences or messages became visible to someone not authorised;
- a nominator learned who declined;
- identity-verification results leaked;
- a database, backup, log or secret was exposed.

## First hour

1. **Open an incident record**: a private channel and a timeline document. Record the time you **became aware**. The 72-hour clock starts then.
2. **Contain without destroying evidence:**
   - Revoke compromised sessions:
     - one account: support uses **Sign a member out everywhere** on the support page (by phone number; audited), or a safety reviewer suspends it in the safety console. Both close its sockets;
     - every session: `UPDATE sessions SET revoked_at = now() WHERE revoked_at IS NULL`, which forces re-sign-in for everyone. Open sockets drop within the 60 s recheck.
   - Rotate exposed secrets (`deployment.md` → Secrets). Rotating `LOOKUP_HMAC_SECRET` or `FIELD_ENCRYPTION_KEY` needs the re-hash/re-encrypt migration, so plan that before rotating unless the key itself leaked.
   - Take the affected surface offline: an operations admin uses the **pause switches** (`/operations`; nominations, introductions and referrals, matching runs, messaging, text alerts). They apply within 10 seconds and are audited. For anything else, block the route at the load balancer or WAF, or scale the API to zero behind a maintenance page.
   - Block abusive IPs at the load balancer or WAF.
   - Take snapshots (a Railway database backup, a log export) **before** cleaning anything.
3. **Scope** using audit logs, which are append-only and record privileged access and state changes, and request logs, searched by request id and route:
   - which data categories (`docs/compliance/data-inventory.md`);
   - how many people;
   - since when;
   - whether the data was encrypted (field-level AES-GCM) and whether keys were exposed.
4. Tell the DPO and the product owner.

## Breach track (Sev 1)

| By        | Action                                                                                                                                                                                                                                                                                                      |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| +24 h     | DPO and counsel decide whether the breach is notifiable (likely risk to rights and freedoms) and whether affected people must be told (high risk)                                                                                                                                                           |
| **+72 h** | **Notify the NDPC** if notifiable, through the channel counsel confirms. Include: nature of the breach, categories and approximate numbers of people and records, likely consequences, measures taken and proposed, DPO contact. If facts are incomplete, notify with what is known and follow up in phases |
| ASAP      | **Tell affected people** where the risk is high. Use plain, discreet wording: no dating terms in the SMS or lock-screen text. Explain what happened, what we did and what they can do (sign out of all devices, watch for impersonation)                                                                    |
| ASAP      | Notify processors or controllers as contracts require: SMS (Termii), identity (Smile ID), email (Brevo), hosting (Railway)                                                                                                                                                                                               |
| +30 days  | Post-incident review: root cause, timeline, what worked, actions with owners. Record every breach, notifiable or not, in the breach register                                                                                                                                                                |

**Never** in public statements, notices or tickets:

- confirm that a specific person is a member;
- reveal who declined;
- include message content.

## Specific playbooks

- **Suspected cross-user data exposure (IDOR/BOLA):**
  - Reproduce in staging.
  - Check the audit and request logs for the route template and its use.
  - Patch, and add a regression test to the relevant e2e suite.
  - Count the affected pairs from logs.
- **OTP abuse or SMS pumping:** check the `AuthFailureSpike` alert and the provider dashboard. Tighten `OTP_MAX_PER_HOUR`, block prefixes and ranges at the provider, and add WAF rules.
- **Leaked staff account:** sign it out everywhere from the support page (another agent or a super admin), remove its admin roles, and review its `audit_logs` actions since the suspected compromise. Case views are audited with a purpose, which shows what it saw.
- **Lost or stolen device of a member:** the member signs in on another device and uses "Sign out of all devices". If they can't, support confirms it is them (for example, by a call from the number on the account) and uses **Sign a member out everywhere**. The answer never says whether the number has an account.
- **Provider outage** (SMS, identity): never pretend success (CLAUDE.md §15). Sign-in shows a delivery failure, and verification stays PENDING. Post a status note.

## After any restore

If a database restore was part of the response, run the deletion replay in `restore.md` **before** reopening traffic.
