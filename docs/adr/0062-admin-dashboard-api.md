# 0062 — Staff routes for the web admin dashboard

Status: Accepted (2026-12-12)

Refines: 0016 (safety review), 0018 (analytics), 0020 (operations controls), 0040 and 0054 (staff
accounts), 0050 (staff second factor).

## Context

Staff tools are leaving the phone app (ADR 0054) for a separate web admin dashboard. The existing
staff routes cover the queues (reports, flags, appeals, verifications, help, support, privacy
requests), pause switches, the overview, the pilot report, roles and audit logs. The dashboard
also needs to look up the account a ticket is about, suspend or restore it, see circles and the
operations pipelines, and chart activity over time. Each of these is a new way for staff to look
at members, so each needs the same limits as the rest: least privilege, minimal fields, nothing
private, and an audit row for every look.

## Decision

All routes are under `/api/v1/admin/…`, so the staff-only guard (0040) and the authenticator code
(0050) apply as on every other staff route. Responses are explicit models in
`@alarina/shared` (`admin.ts`). Lists use cursor pagination (`cursor` = the last row's id,
`limit` up to 100).

**Find an account.** `GET /admin/users?q=&status=&role=&cursor=&limit=` — SUPER_ADMIN,
OPERATIONS_ADMIN, SUPPORT_AGENT, SAFETY_REVIEWER.
- Exact search only: a whole email address (normalised, matched by its keyed hash) or at least
  the first 8 characters of an account id. Never a name, never a partial email, and no query
  lists nobody but staff (`role=<staff role>`). This stops the search being used to browse.
- A row: id, first name, masked email, account status (active, suspended, pending deletion,
  deleted, guest, set-up profile), created, roles, ID status, matchmaking status (participating,
  setting up, withdrawn, recommender only, not started).
- Audited `admin.members_searched` with the query type, filters and the ids returned. The query
  text is never stored.

**Account summary.** `GET /admin/users/:id` — same roles. Status, last active (UTC day only),
sign-in methods, roles, ID status with provider and whether a provider reference exists (never
evidence), counts (reports made, blocks made, active sessions, friends, circles run and joined,
open help requests), suspension state and history, and consent records (type, status, policy
version, dates).
- Reports against and blocks against the person, the removal from matching and matching-restriction
  history are shown only to SAFETY_REVIEWER and SUPER_ADMIN, and only as counts and reason codes.
  Nobody learns who reported or blocked them.
- Faith and genotype consent records (`SENSITIVE_DATA_FAITH`, `SENSITIVE_DATA_GENOTYPE`) are left
  out for anyone whose only access is SUPPORT_AGENT: even that someone agreed to be asked is
  sensitive (product owner, 2026-12-12). Other member-detail roles see type and dates only.
- Never: messages, chat media, photos, profile answers, preferences, genotype, faith, intention,
  notes, recommendation text, phone or full email.
- Audited `admin.member_viewed` on every view.

**Suspend and restore.** `POST /admin/users/:id/suspend {reasonCode, note?}` and
`POST /admin/users/:id/restore {reasonCode?}` — SUPER_ADMIN, SAFETY_REVIEWER, OPERATIONS_ADMIN.
- They wrap the existing safety mechanics (`SafetyReviewService`): a suspension is a safety
  incident, so it signs the person out everywhere, closes introductions, makes conversations
  unavailable, and can be appealed (0020). Restore lifts the suspension only; a removal from
  matching is a separate decision and stays.
- Reason codes come from fixed lists (`ADMIN_SUSPEND_REASONS`, `ADMIN_RESTORE_REASONS`, a subset
  of the safety codes; restore defaults to `APPEAL_UPHELD`). The optional note (500 characters)
  is encrypted on the incident and never copied to audit logs or shown back.
- Never on yourself (`SELF_ACTION`); on another staff account only by a SUPER_ADMIN
  (`STAFF_TARGET`).
- Step-up (`@RecentSignIn`, 0020), as for support sign-out and role changes.
- Audited `admin.member_suspended` (reason, incident, sessions ended) and `admin.member_restored`.

**Circles.** `GET /admin/circles?state=&cursor=&limit=` and `GET /admin/circles/:id` —
SUPER_ADMIN, OPERATIONS_ADMIN, SAFETY_REVIEWER.
- State is FORMING (fewer than two members), OPEN or LISTED (open and public). A circle left
  with nobody is deleted (0036), so there is no closed state to list.
- The list: name (null when it follows the coordinator's name), state, created, member count,
  coordinator id, sister circle running, open join requests (a quiet "Not now" is not open),
  active passes. No member identities, no coordinator name.
- The detail adds the coordinator's first name and visibility, and for SAFETY_REVIEWER and
  SUPER_ADMIN only, member ids with join dates. Audited `admin.circle_viewed`; lists audited
  `admin.circles_listed`.

**Operations lists.** `GET /admin/invitations`, `GET /admin/friend-setups`,
`GET /admin/passes?state=` — SUPER_ADMIN, OPERATIONS_ADMIN. Ids, states and dates only: an
invitation's channel and status (plus counts by status), a friend set-up's state (draft, sent,
shown, expired, claimed, closed), a pass's circle and dates. Never an invitee's contact, a
set-up's name, email or photo, or who holds a pass. Each read audited with its count.

**Trends.** `GET /admin/analytics/trends?metric=&range=7d|30d|90d&bucket=day|week` and
`GET /admin/analytics/activity?metric=signups|reports&range=` — SUPER_ADMIN, OPERATIONS_ADMIN,
ANALYST.
- Metrics: signups (not guests, set-up profiles or App Review people), invitations sent and
  accepted, circle joins, matches (introductions both confirmed), reports opened, verifications
  completed. Computed on request from the live database, as the pilot report (0018).
- Trends are UTC day buckets, or weeks starting Monday. The heatmap is weekday × hour in Lagos
  time.
- Every bucket and cell goes through the pilot report's suppression (`suppress`): 1–4 is hidden
  as `null` with `suppressed: true`, and if exactly one is hidden the next smallest is hidden
  too. Zero stays zero.
- Missing is not zero: `status` is `NO_DATA` when nothing happened in the window, and
  `firstRecordDay` says when the first record of that kind exists, so earlier buckets read as
  "before we had data".
- Audited `analytics.trends_viewed` and `analytics.activity_viewed`.

## Consequences

- No schema change. The routes sit in a new `admin-console` module, with trends in `analytics`.
- The BOLA probe skips `/admin/*` by design (it probes member routes as a stranger); these routes
  are covered by role tests in `test/admin-console.e2e-spec.ts`, including the second factor.
- Retention still applies: reports and invitations past their retention are gone, so long
  ranges can undercount. Suppression hides real signal early in the pilot. Both are intended.

## Amendment (2026-12-12): a member list for super admins

The product owner asked for a member list. `GET /admin/users/list?status=&cursor=&limit=` is
**SUPER_ADMIN only**. It returns every account except staff and the App Review demo world, newest
first and paged (50 by default, 100 at most). Each row has only the id, first name, account status
and join date: no email, roles, verification or matchmaking status. Browsing shows that an account
exists, not whether someone is single, in matchmaking or verified.
- Every page is audited as `admin.members_listed`, with the ids it showed.
- There is still no name search. Opening a row uses the normal audited account view.
- Other roles keep exact lookup only.
- This widens staff access to the existing-account list, so it belongs in the pilot privacy and
  legal review (NDPA least-privilege).


## Amendment 2 (2026-12-12): super admins see everything except private content

The product owner decided that a SUPER_ADMIN sees every account in full. Other roles are unchanged
and keep exact lookup, masked emails and counts.
- **Rows** (search and list) carry the full `email` for super admins only. The key is absent for
  other roles.
- **Search:** super admins may search by any part of a name (case-insensitive) and may list or
  filter everyone without a query. Other roles still get `SEARCH_NOT_ALLOWED` / `QUERY_REQUIRED`.
  The audit row records the query type (`name`, `all`, …), never the text.
- **Account view:** super admins get a `profile` section (null for every other role). It holds
  the full name, email, phone, relationship status, matchmaking profile status, gender and gender
  sought, age, state and area, bio, intention, marriage timeline, availability, activation and
  withdrawal dates, photo and prompt counts, and the circles they run or joined.
- **Still never shown, to anyone in the dashboard:** chats and chat media; genotype and faith
  (ADRs 0038 and 0004 promise members these are never displayed to anyone); ID evidence (never
  stored).
- The pilot privacy and legal review must cover this. Under the NDPA, a role that can read every
  member's profile needs a documented purpose, a small number of holders, and a regular review of
  the audit log.

## Amendment 3 (2026-12-12): profile photos for super admins

The product owner asked that super admins also see members' profile photos.
`GET /admin/users/:id/photos/:position` is SUPER_ADMIN only and sent with `Cache-Control: private,
no-store`. Each view is audited as `admin.member_photo_viewed` with the position. The profile gives
`photoPositions` so the dashboard can show them. Chat photos and videos remain off limits; a
reported chat item is still seen only in an opened safety case (ADR 0052).


## Amendment 4 (2027-01-02): names and real counts for super admins

The owner asked why Circles showed ids instead of names, and why Analytics hid small numbers from
them. A super admin can already open every account, so neither protected anyone from them.

- **Circles:** super admins read the coordinator's and members' names and press one to open the
  account. Every other role still gets ids only. Who holds a pass is still never shown.
- **Analytics:** for super admins every count is exact (`smallestCell`). Other roles keep the limit
  of 5 (ADR 0018). Files saved from Export hide small counts for everyone, because a file travels
  further than the dashboard.
- **Sign-ups** opens the people behind the number (`GET /admin/users/list?signedUpFrom=`, super
  admins only, each page audited). Matches, accepted invitations and circle joins open a list of
  days, never of people. Staff accounts no longer count as sign-ups.
- **Removed because they did nothing or repeated something:** the matching run and its pause switch
  while anonymous suggestions are off (ADR 0034), marketing spend and acquisition cost (never
  collected), the circle state rings (the filter says the same, and they read 0 once filtered), the
  second copy of the trends, rates and weekly rhythm, and reference numbers that opened nothing.
