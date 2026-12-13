# 0059 — Hosting on Railway

Status: Accepted (2026-12-10). Replaces the hosting row of ADR 0008; nothing runs on AWS.

## Decision

- **Everything runs on Railway**, in one project per environment (staging, production):
  - the API and the web app as services built from their Dockerfiles;
  - Railway PostgreSQL and Railway Redis.
- **Region:** EU West (Amsterdam), the closest Railway region to Lagos. Railway has no African
  region, so this is a cross-border transfer and still **needs legal sign-off** (DPIA R8).
- **Traffic between services stays on Railway's private network** (`*.railway.internal`, encrypted
  with WireGuard). The API refuses a database or Redis address that is neither TLS nor private
  (ADR 0050, `env.ts`).
- **Secrets** are Railway service variables, sealed so they can't be read back in the dashboard;
  never in images or the repository.
- **Backups:** Railway Postgres point-in-time recovery (Pro plan). A restore always makes a new
  database service beside the live one.
- **Photos and chat media** stay encrypted inside Postgres (ADRs 0027, 0052). When volume demands
  it, the move is to S3-compatible object storage (Railway's buckets or Cloudflare R2) behind the
  same services.
- **The photo check** (ADR 0058) runs inside the API container (TensorFlow.js WebAssembly, plus
  `ffmpeg` for video frames), so it needs no other service.

## To confirm with Railway, in writing, before launch

1. Disk and backup encryption at rest, and where backups are kept.
2. How long point-in-time recovery reaches back (community answers say about four weeks).
3. How long Railway keeps service logs on our plan. The deletion ledger (`restore.md`) must
   outlast the backups by 30 days; if Railway's log history is shorter, ship the API's logs to a
   log service that keeps them long enough.
4. Their data processing agreement and list of sub-processors.

## Consequences

- No AWS account is needed.
- Railway's dashboard gives CPU, memory and disk graphs; alert rules live in `monitoring.md`.
- A web application firewall, if wanted, means putting Cloudflare in front of the public domains.
