# Monitoring and alerting

Policy: ADR 0018. Code: `apps/api/src/observability/`.

## Endpoints

| Endpoint                     | Use                         | Auth                                                 |
| ---------------------------- | --------------------------- | ---------------------------------------------------- |
| `GET /api/v1/health`         | Liveness (load balancer)    | none; returns `{status:"ok"}`                        |
| `GET /api/v1/health/ready`   | Readiness: database + Redis | none; returns status per dependency only             |
| `GET /api/v1/health/metrics` | Prometheus scrape           | `Authorization: Bearer $METRICS_TOKEN`; 404 if unset |

Expose `/health/metrics` on the private network only. Block it at the public load balancer. Generate the token with `openssl rand -hex 32`, store it as a sealed Railway variable, and set it on both the API and the scraper.

## Metrics

| Metric                                                         | Labels                           |
| -------------------------------------------------------------- | -------------------------------- |
| `alarina_http_requests_total`                                  | method, route (template), status |
| `alarina_http_request_duration_seconds` (histogram)            | method, route                    |
| `alarina_unhandled_errors_total`                               | type (error class)               |
| `alarina_realtime_connections`                                 | — (per instance)                 |
| `alarina_queue_jobs`                                           | queue, state                     |
| `alarina_notifications_total`, `alarina_notifications_overdue` | kind, outcome (ADR 0019)         |
| `alarina_process_*`, `alarina_nodejs_*`                        | Node defaults                    |

Labels never contain ids, phone numbers, query strings or user input. Unknown paths are labelled `unmatched`. `test/monitoring.e2e-spec.ts` checks this.

## Error reports

Each unhandled error (HTTP 500) produces one `Errors` log line:

- `err.type`, `err.code`, up to 15 stack frames;
- `requestId`, `method`, `route`.

The message is dropped for database errors and capped at 200 characters otherwise. To trace a member's support case, search for the `x-request-id` the client received; pino's request log carries the same id. To add a hosted error tracker, implement `ErrorReporter` and bind it in `ObservabilityModule`. Only do that once the vendor has a DPA and the transfer has been reviewed (ADR 0008).

## Alert rules (Prometheus)

Thresholds are starting points for the pilot. Tune them after two weeks of real traffic.

```yaml
groups:
  - name: alarina
    rules:
      - alert: ApiDown
        expr: up{job="alarina-api"} == 0
        for: 2m
        labels: { severity: page }
      - alert: High5xxRate
        expr: |
          sum(rate(alarina_http_requests_total{status=~"5.."}[5m]))
            / sum(rate(alarina_http_requests_total[5m])) > 0.02
        for: 5m
        labels: { severity: page }
      - alert: UnhandledErrors
        expr: increase(alarina_unhandled_errors_total[15m]) > 5
        labels: { severity: ticket }
      - alert: SlowRequests
        expr: |
          histogram_quantile(0.95, sum by (le) (rate(alarina_http_request_duration_seconds_bucket{route!="unmatched"}[5m]))) > 1
        for: 10m
        labels: { severity: ticket }
      - alert: OtpSendFailures # sign-in depends on SMS delivery
        expr: increase(alarina_http_requests_total{route="/api/v1/auth/otp/request",status=~"5.."}[15m]) > 3
        labels: { severity: page }
      - alert: DeadLetterJobs
        expr: alarina_queue_jobs{queue="deadLetter",state="waiting"} > 0
        for: 10m
        labels: { severity: ticket }
      - alert: QueueBacklog
        expr: alarina_queue_jobs{queue="notifications",state="waiting"} > 100
        for: 15m
        labels: { severity: ticket }
      - alert: TextAlertsFailing # SMS provider rejecting nudges
        expr: increase(alarina_notifications_total{outcome="DELIVERY_FAILED"}[1h]) > 3
        labels: { severity: ticket }
      - alert: TextAlertsOverdue # sweep not running (workers down?)
        expr: alarina_notifications_overdue > 0
        for: 15m
        labels: { severity: ticket }
      - alert: AuthFailureSpike # possible credential stuffing / OTP brute force
        expr: sum(rate(alarina_http_requests_total{route="/api/v1/auth/otp/verify",status=~"4.."}[10m])) > 1
        for: 10m
        labels: { severity: ticket }
      - alert: RateLimitSpike
        expr: sum(rate(alarina_http_requests_total{status="429"}[5m])) > 5
        for: 10m
        labels: { severity: ticket }
      - alert: EventLoopLag
        expr: alarina_nodejs_eventloop_lag_p99_seconds > 0.5
        for: 5m
        labels: { severity: ticket }
      - alert: MemoryHigh
        expr: alarina_process_resident_memory_bytes > 1.5e9
        for: 15m
        labels: { severity: ticket }
```

Also:

- **Readiness:** the load balancer should take out any instance whose `/health/ready` fails for 3 checks in a row.
- **Postgres on Railway** (service metrics and alerts): CPU above 80%, volume above 80% full, connections above 80% of the maximum, and any backup failure.
- **API memory:** the photo check's model adds roughly a few hundred MB; alert above 80% of the service's limit.
- **Certificates:** expiry within 21 days.

`page` alerts go to the on-call phone. `ticket` alerts go to the ops channel. See `incident-response.md`.
