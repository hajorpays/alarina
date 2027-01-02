# ADR 0018 — Pilot analytics and operational monitoring

**Status:** Accepted · **Date:** 2026-11-10

## Context

The Lagos pilot needs two kinds of numbers, and they have different privacy risks:

- **Business analytics** (CLAUDE.md §6.14): funnels, acceptance rates, safety totals. These are about people. A small cohort makes an aggregate identifying. "1 report of harassment in Ikoyi this week" can point to a person.
- **Operational monitoring**: request rates, latency, errors, queues and connections. These are about the system. But labels, log lines and error messages can still leak identifiers, phone numbers and query values.

CLAUDE.md also requires us to never fabricate metrics, to separate missing analytics from zero activity, and to keep relationship data out of aggregate dashboards.

## Decisions

### Analytics

- **Computed on request from the live database. No analytics tables, events or third-party analytics SDKs.** A report is a read-only pass over existing records for a window: UTC days, `to` inclusive, at most 366 days, defaulting to the last 30 days. Nothing new is collected about anyone.
- **Who sees it:** `GET /api/v1/admin/analytics` is open to `ANALYST` and `SUPER_ADMIN` only. Every view writes an `analytics.viewed` audit entry containing the window.
- **Aggregates only:**
  - The response has no ids, names, areas below the Lagos-area level, or per-person rows.
  - Breakdowns are by age band, area and intention, across _active eligible participants_ only.
  - Report categories are counts.
- **Small-cell suppression:**
  - Any breakdown cell below `MIN_CELL_SIZE = 5` is suppressed and shown as "<5".
  - If exactly one cell is suppressed, the next smallest is suppressed too (complementary suppression), so a total minus the other cells can't reveal it.
  - Rates over funnels (invitations, referrals, proposals) are not suppressed, because their counts are not about a sensitive attribute and the viewers are audited staff. A rate with no denominator reports `NO_DATA`, not 0%.
- **Status on every metric:**
  - `OK`.
  - `NO_DATA`: the platform tracks this, but nothing happened in the window, or too little to show.
  - `NOT_TRACKED`: the platform does not record this. Marketing spend, acquisition cost and user feedback have no source yet, and the dashboard says so rather than showing 0.
- **Hypotheses next to actuals:** pilot targets from §6.14 are shown as _hypotheses_, never as benchmarks.
- **Platform-discovered introductions are reported separately from direct and referral introductions**, as §6.14 requires.
  - "Across networks" counts discovered pairs whose nominators differ, or where either person registered independently.
  - That comparison happens inside the query, and nominator identities never leave it.
- Definitions: `docs/operations/analytics.md`.

### Operational monitoring

- **Prometheus metrics** at `GET /api/v1/health/metrics`:
  - Disabled (404) unless `METRICS_TOKEN` (32+ characters) is set.
  - Then it requires `Authorization: Bearer <token>`, compared in constant time. The session cookie is never accepted.
  - Excluded from OpenAPI and from the IP throttle.
  - Route it on the private network only. The token is a second layer, not the first.
- **Labels:** HTTP method, status, error type and queue names, plus **route templates** such as `/api/v1/introductions/:id`, never the raw URL. Unmatched paths, including Nest's 404 wildcard, are labelled `unmatched`, so scanners cannot create unbounded label values and query strings never appear.
- **Metrics:**
  - request count;
  - latency histogram;
  - unhandled errors by type;
  - real-time sockets per instance;
  - BullMQ job counts per queue and state, including the dead-letter queue;
  - Node process defaults (CPU, memory, event-loop lag, GC).
- **Error reporting** goes through a replaceable `ErrorReporter` provider. The default writes one structured log line containing:
  - error type, code and up to 15 stack frames;
  - request id, method and route template.

  The message is **dropped** for Prisma and database errors, which can quote values from the failed query, and truncated to 200 characters otherwise. Bodies, cookies and raw URLs are never included. A hosted service (e.g. Sentry) can be added behind the same interface once there is an account and a data-processing agreement.

- **Deletion ledger:**
  - Every account deletion writes one `account.deleted` log line, carrying the account id only, after the transaction commits.
  - Logs are kept outside the database, so the ledger survives a database restore.
  - `replay-deletions` re-applies those deletions after a restore through the same idempotent erase path (`docs/operations/restore.md`).
- Alert rules: `docs/operations/monitoring.md`.

## Consequences

- Analytics cost grows with the size of the pool, because every report recomputes eligibility. That is fine for a pilot of hundreds to low thousands of people. Move to nightly aggregates when a report takes more than about 2 s.
- Suppression hides real signal in small cohorts early in the pilot. That is intended.
- There are no product-usage analytics (page views, clicks). Add them only with a documented purpose and consent decision.
- Prometheus and the log pipeline (Railway's logs, ADR 0059) are operator infrastructure. Their configuration lives in deployment, not in this repository.

Amended 2027-01-02 (ADR 0062, amendment 4): super admins see exact counts on screen; every other role, and every exported file, keeps the limit.
