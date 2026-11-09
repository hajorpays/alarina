# Deployment

Target (ADR 0008): AWS — containerised API and web, RDS PostgreSQL, ElastiCache Redis, private S3.
Region `af-south-1` or `eu-west-1`, **subject to legal sign-off on cross-border transfer**.

## Environments

| Env        | `NODE_ENV`  | Providers                      | Notes                                          |
| ---------- | ----------- | ------------------------------ | ---------------------------------------------- |
| local      | development | mock                           | `docker compose up -d`; dev SMS outbox enabled |
| test / CI  | test        | mock                           | `alarina_test` DB; IP throttle disabled        |
| staging    | staging     | **real** (sandbox credentials) | API refuses to start with mocks                |
| production | production  | **real**                       | OpenAPI UI disabled; secure cookies            |

## Release steps

1. Build images: `docker build -f apps/api/Dockerfile -t alarina-api .` and `docker build -f apps/web/Dockerfile --build-arg ... -t alarina-web .` (set `API_ORIGIN` for the web build).
2. Run migrations as a one-off task: `npx prisma migrate deploy` (review SQL first; migrations are forward-only in production).
3. Deploy API, then web. Health: `GET /api/v1/health` (liveness), `GET /api/v1/health/ready` (readiness).
4. Set `TRUST_PROXY=true` behind the load balancer; terminate TLS at the LB with HSTS.

## Secrets

`LOOKUP_HMAC_SECRET`, `OTP_HMAC_SECRET`, `FIELD_ENCRYPTION_KEY` — 32 random bytes each, stored in a secrets manager (AWS Secrets Manager/SSM), never in images or the repo. Rotating `LOOKUP_HMAC_SECRET` or `FIELD_ENCRYPTION_KEY` requires a re-hash/re-encrypt migration — plan before rotating.

## Backup & recovery

- RDS automated backups with point-in-time recovery (≥ 7 days; proposed 14), encrypted at rest.
- Quarterly restore drill into an isolated account; document RTO/RPO results.
- Backups inherit the retention rules in `docs/compliance/data-inventory.md`; deletion requests are honoured on restore by replaying the deletion log (Phase 6).
