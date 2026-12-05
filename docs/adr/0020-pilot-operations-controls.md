# ADR 0020 — Pilot operations controls: pause switches, step-up, support sign-out, appeals, feedback

**Status:** Accepted · **Date:** 2026-11-10 · Closes security-controls gaps 4–6 and the pilot-readiness should-do items

## Context

The pilot-readiness review (`docs/pilot-readiness.md`) and the security-controls review listed operational gaps:

- no way to switch off a risky surface during an incident without a deploy;
- sensitive staff actions (legal hold, role grants) protected only by the staff member's session;
- engineers revoking a member's sessions with SQL when a phone is lost;
- no way for a suspended member to ask for a decision to be reviewed;
- no feedback channel, so the "user feedback" metric was NOT_TRACKED.

## Decisions

### Pause switches

- Five surfaces can be paused: new nominations and invitation resends, new friend introductions and referrals, platform matching runs, sending messages, and text-message nudges.
- **Safety and privacy routes can never be paused:** reports, blocking, sign-in and sign-out, copies of data and account deletion.
- Stored in `feature_flags` as `pause.<SURFACE>` (enabled = paused). Each API instance caches for 10 seconds, so a change applies everywhere within that time.
- HTTP routes carry `@Pausable(surface)` and a global `PauseGuard` refuses them with `503 SERVICE_PAUSED` and a neutral message. The matching run returns `ran: false, reason: 'PAUSED'` (expiry still runs). The notification sweep claims nothing; due rows wait and go through every check again when sending resumes.
- `GET /admin/pauses`, `PUT /admin/pauses/:surface` — SUPER_ADMIN and OPERATIONS_ADMIN; changing one needs step-up; audited `operations.paused` / `operations.resumed`.

### Step-up for sensitive staff actions

- `@RecentSignIn()` with a global `RecentSignInGuard`: the session must have been created by an OTP sign-in within `REAUTH_MINUTES` (default 30), the same rule account deletion already used. Otherwise `403 REAUTH_REQUIRED`; the staff UI links to sign-in and back.
- Applied to: changing pause switches, support sign-out, legal hold, and granting or removing roles.
- This is a re-OTP, not a second factor. A stolen phone still passes; that is accepted for the pilot.

### Support sign-out

- `POST /admin/support/sign-out-everywhere {phone, reason}` — SUPPORT_AGENT and SUPER_ADMIN, step-up, 10 per minute.
- **Never enumerates:** the response is the same constant `202` whether or not the number has an account. Deleted accounts and the agent's own account are skipped.
- Revokes every session and closes live sockets (`SessionService.revokeAll`). The member signs in again with a code.
- Audited `support.signed_out_everywhere` with the affected user id (or `none`), the reason code and the number of sessions revoked. The phone number is never logged.
- Support agents must confirm they are speaking to the member before using it (runbook).

### Appeals (suspensions only)

- A suspended person can't sign in, so after a correct OTP the `ACCOUNT_UNAVAILABLE` error carries either a short-lived **appeal token** (AES-GCM encrypted `{user, incident, expiry}`, 15 minutes) or the **status** of the appeal already made. Only someone who just proved they hold the phone learns this, and only for SUSPENDED accounts.
- `POST /appeals {token, details}` — public, throttled; 20–1,000 characters; one appeal per suspension (`409 ALREADY_APPEALED`). The token stops working if the account was reinstated or a newer decision exists. Details are encrypted.
- `GET /admin/appeals`, `POST /admin/appeals/:id/decide {KEEP|REVERSE}` — SAFETY_REVIEWER and SUPER_ADMIN. **The reviewer who made the decision can't decide the appeal** (`403 SELF_REVIEW`). The queue shows the pseudonymous subject reference, never a name.
- REVERSE goes through the normal audited reinstatement (`APPEAL_UPHELD`) and queues one generic text (`APPEAL_DECIDED`). KEEP changes nothing; the person sees the outcome next time they try to sign in. No one learns who reported them.
- **Removal from matching (MATCHING_RESTRICTED) is not appealable yet.** Those members are not told about it (ADR 0016), and telling them could point to a reporter. This is an open product question.

### Feedback

- `POST /feedback {topic, rating 1–5}` — five a day per member. **No free text**, so it can't hold anyone's private details.
- Analytics shows the count and a rating distribution with the usual small-cell suppression. No per-person rows.
- Kept 365 days; included in the copy of data; deleted with the account.

### Re-verification reminders

- Maintenance queues one `VERIFICATION_EXPIRING` nudge per VERIFIED record 30 days before it expires, never repeated for the same record. It is dropped as not relevant if the person has started a new verification or the record changed.

## Consequences

- Incident response no longer needs SQL for the common cases (`operations/incident-response.md`).
- New tables `safety_appeals` and `feedback` (migration `operations_appeals_feedback`); new notification kinds; appeal details are cleared after the report retention period from the decision, and with the account.
- Covered by `test/operations.e2e-spec.ts` (15 tests) and guard unit tests.
