# 0076: System health page: downtime, failures, Sentry and PostHog in the admin dashboard

- Status: Accepted (owner, 2026-12-25)
- Refines: 0018 (operational metrics), 0062/0063 (admin dashboard), 0075 (Sentry and PostHog)

## Context

The owner wants one place in the admin dashboard to see every failure: server downtime, the
database, background jobs, email, and what Sentry and PostHog see, without opening four tools.

## Decision

1. **The API watches itself.** Every minute (`SYSTEM_MONITOR=on`, the default) it checks the
   database (`SELECT 1`, slow over 1 s), Redis (ping, slow over 0.5 s), the background workers (the
   every-minute outbox sweep must have finished in the last 5 minutes) and, every 10 minutes, the
   email provider (SMTP sign-in or Brevo's account call; nothing is sent).
2. **Incidents.** Two failed checks in a row open a DOWN incident (three slow ones a SLOW one),
   dated from the first failing check; one good check closes it. Rows hold the part, severity, a
   short reason code and the times, never provider messages. While the database is down, the
   incident is held in memory and written once it is back.
3. **API downtime from a heartbeat.** The API writes a heartbeat each minute. On start-up, a gap
   over 3 minutes since the last beat is recorded as API downtime (crash, outage, stuck deploy),
   and incidents a previous process left open are ended at its last beat. Rolling deploys overlap,
   so they don't count.
4. **Failures counted by hour**: unhandled API errors (method and route template, error class),
   background jobs that ran out of retries (queue/job, error class), and failed email and push
   sends (provider, code). Counts collect in memory and are added once a minute; labels are
   stripped of ids, addresses, tokens and long numbers.
5. **Sentry and PostHog read-only.** With `SENTRY_API_TOKEN` (scopes `event:read`, `project:read`,
   `org:read`) and `SENTRY_ORG`, the page lists each project's open issues (titles scrubbed again,
   links only to sentry.io), cached for a minute. With `POSTHOG_PERSONAL_API_KEY` and
   `POSTHOG_PROJECT_ID`, it shows events and devices in the last day and the last event time,
   cached for 5 minutes, as proof the funnel is receiving data.
6. **The page** (`/system`, super and operations admins): each part's live state and 30 Lagos days
   of uptime; downtime and slow spells; failures by hour and the biggest groups; queues; Sentry;
   PostHog; and how each outside service is set up (live, test or off; never a key).
7. **Retention:** incidents 180 days, hourly failure counts 90 days (maintenance job).

## Consequences

- If the whole host is down, the page can't load. The downtime still shows once the API is back,
  from the heartbeat gap. An outside uptime check (Railway's own, or a free pinger hitting
  `/api/v1/health/ready`) is still worth adding so someone is told while it happens.
- A single replica sees its own checks; with several replicas the heartbeat is shared, and live
  states are per replica.
