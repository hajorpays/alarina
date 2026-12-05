# Load test — baseline

Script: `apps/api/scripts/load-test.mjs`, run with `pnpm --filter @alarina/api load-test [base] [seconds] [concurrency]`. It has no dependencies, refuses non-local hosts, and signs in one fictional account through the mock-SMS dev outbox.

## How it was run (2026-11-10)

- **Machine and processes:**
  - one developer laptop (Windows 11, 8 logical CPUs);
  - **one** API process, built (`node dist/main.js`), on port 4100;
  - Postgres 16 and Redis 7 in local Docker, on the same machine as the load generator.
- **Settings:**
  - `NODE_ENV=test` and `DISABLE_IP_THROTTLE=true`, so the 120-per-minute per-IP limiter does not cap a single-IP load generator;
  - `LOG_LEVEL=warn`;
  - default Prisma connection pool;
  - 25 concurrent workers, 20 s per scenario.

## Results

| Scenario                   | Requests | req/s | p50 ms | p95 ms | p99 ms | max ms | Status    |
| -------------------------- | -------: | ----: | -----: | -----: | -----: | -----: | --------- |
| Liveness `/health`         |   17,554 |   878 |   23.3 |   60.4 |  115.5 |  236.2 | 200 × all |
| Readiness (DB + Redis)     |    6,418 |   321 |   61.7 |  165.8 |  291.9 |  425.8 | 200 × all |
| `/auth/me` without session |   15,848 |   792 |   26.5 |   60.1 |  121.9 |  247.0 | 401 × all |
| `/auth/me` with session    |    2,951 |   148 |  158.6 |  251.8 |  388.5 |  514.3 | 200 × all |
| `/participants/me`         |    2,034 |   102 |  234.7 |  345.2 |  513.8 |  659.5 | 200 × all |
| `/conversations`           |    3,764 |   188 |  126.1 |  197.5 |  261.0 |  469.9 | 200 × all |
| `/introductions`           |    3,581 |   179 |  134.1 |  194.1 |  238.9 |  443.5 | 200 × all |

- **Errors:** zero network errors, zero 5xx.
- **After the run:** resident memory 370 MB; event-loop p99 lag 98 ms, which reflects how saturated the run was.
- **Metrics check:** the `/health/metrics` counters matched the request counts exactly.

## Reading the numbers

- **These are one-machine numbers under saturation, not production capacity.** At 25 concurrent clients, latency is mostly queueing. A real request mix at pilot volume will be far below saturation.
- **Pilot sizing:** a few hundred to a few thousand members, each making a handful of requests a minute while active, is roughly 5–30 req/s at peak. That is an order of magnitude below what one instance served here. Run two instances for availability, not capacity.
- **Authenticated requests cost ~5× an unauthenticated one.**
  - Each resolves its session (one indexed query with roles) and then does its own reads; Prisma `include` adds round trips.
  - The participant view is the heaviest, because it assembles profile, preferences, consents and verification.
  - Optimise only if production p95 exceeds 500 ms (see the `SlowRequests` alert).
- **Not measured:**
  - WebSocket fan-out at volume;
  - matching-engine runs over a large pool;
  - analytics report time over a large pool (ADR 0018: move to nightly aggregates beyond ~2 s);
  - SMS provider throughput.

  Repeat this test on staging infrastructure, with a seeded pool of about 2,000 fictional participants, before the pilot opens.
