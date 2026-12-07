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
2. Run migrations as a one-off task with the **migrator** role: `npx prisma migrate deploy` (review SQL first; migrations are forward-only in production). The API itself connects as `alarina_app`, which can read and write rows but can't change tables or touch audit logs (`infra/postgres/roles.sql`, ADR 0050).
3. Deploy API, then web. Health: `GET /api/v1/health` (liveness), `GET /api/v1/health/ready` (readiness).
4. Set `TRUST_PROXY=true` behind the load balancer; terminate TLS at the LB with HSTS.
5. **Background jobs during a rolling deploy:** old and new instances share the queues. A new job _name_ on an existing queue will be picked up and failed by old workers, so put new job types on a new queue (as the `outbox` sweep does, ADR 0019), or ship worker support one release before producers use it.

## Real-time connections (ADR 0017)

- The API serves Socket.IO at `/api/v1/socket`. The load balancer or proxy in front of the API must allow WebSocket upgrades on that path and use an idle timeout above 60 seconds.
- With more than one API instance:
  - set `REALTIME_REDIS_ADAPTER=true` (the default in staging and production);
  - enable **sticky sessions** for `/api/v1/socket`, which the long-polling fallback needs.
- If the web tier's proxy does not forward WebSocket upgrades, set `NEXT_PUBLIC_REALTIME_ORIGIN` to the API's public origin at web build time. That origin must be in the API's `WEB_ORIGINS`.

## Secrets

`LOOKUP_HMAC_SECRET`, `OTP_HMAC_SECRET`, `FIELD_ENCRYPTION_KEY` — 32 random bytes each, stored in a secrets manager (AWS Secrets Manager/SSM), never in images or the repo. Rotating `LOOKUP_HMAC_SECRET` requires a re-hash migration — plan before rotating.

**Rotating the field encryption key (ADR 0050).**
1. Generate 32 random bytes. Add the new key to `FIELD_ENCRYPTION_KEYS` as `id:base64` (for example `k2:...`), then set `FIELD_ENCRYPTION_KEY_ID=k2` and deploy. New values are written with `k2`, and old ones still read.
2. Run `node dist/cli/rotate-field-keys.js` until it reports `reEncrypted: 0, failed: 0`. It finds every `*Encrypted` column from the schema and prints counts only.
3. Retire the old key from the running service. Keep it in the secrets store for as long as backups that use it are kept.

Do this after any suspected key exposure, and on a schedule (proposed: yearly).

## Backup & recovery

- RDS automated backups with point-in-time recovery (≥ 7 days; proposed 14), encrypted at rest.
- Quarterly restore drill into an isolated account; document RTO/RPO results.
- Backups inherit the retention rules in `docs/compliance/data-inventory.md`.
- Deletions are honoured after a restore by replaying the **deletion ledger**: the `account.deleted` log lines, which live in CloudWatch, outside the database. Run `node dist/cli/replay-deletions.js` (`docs/operations/restore.md`). Keep log retention at least as long as backup retention plus 30 days.

## Monitoring (ADR 0018)

- Set `METRICS_TOKEN` (32+ characters) and scrape `GET /api/v1/health/metrics` from the private network with `Authorization: Bearer …`. Block that path at the public load balancer.
- Alert rules, error reports and dashboards: `docs/operations/monitoring.md`. Incident and breach procedure: `docs/operations/incident-response.md`.

## Referral links opening in the mobile app

The app handles `/r/<token>` (`src/app/(app)/r/[token].tsx`), and the web link page offers
"Open in the Alárinà app" (`alarina://r/<token>`) when you are signed out on the web. A link
opened while signed out is held in memory only and opens once you sign in.

To make the shared `https://<domain>/r/<token>` link open the app directly (universal links /
Android App Links), once the production domain is known:

1. Add `ios.associatedDomains: ["applinks:<domain>"]` and an Android `intentFilters` entry
   (`autoVerify: true`, `https`, host `<domain>`, `pathPrefix: "/r/"`) to `apps/mobile/app.json`.
2. Serve `/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json` from the web
   app for bundle/package `ng.alarina.app`.
3. Ship a development or store build (Expo Go cannot claim a domain).

## The member app on the web (Expo web build)

The phone app in `apps/mobile` also builds for the browser, with the same screens, so it can go
live on the web before the store releases. The Next.js app in `apps/web` stays for the landing
page, legal pages, guest matchmaker links and staff tools.

Build: `pnpm --filter @alarina/mobile build:web` with `EXPO_PUBLIC_API_URL` (and
`EXPO_PUBLIC_WEB_URL`) set. This produces a static single-page app in `apps/mobile/dist`. Host it
on any static host or CDN, and **send `index.html` for every path that isn't a file**, so links
such as `/chats/<id>` and `/r/<token>` open.

How it differs from the phone:

- **Sign-in** uses the httpOnly `SameSite=Lax` session cookie (ADR 0011), not a stored token.
  Host the app and the API on the same site (for example `app.<domain>` and `api.<domain>`), so
  the cookie is sent. Add the app's origin to the API's `WEB_ORIGINS`; the live-chat connection
  checks the same list.
- **Small preferences** (appearance, Discover's "Later" ids, hints) live in `localStorage`.
  Nothing secret is stored there.
- **"Continue with Google"** uses the same sealed handoff as the phone: Google returns to the
  app's `/sign-in`, and only the tab that started holds the verifier that turns the handoff into
  a session (set as the cookie). The API accepts a return address only on an origin listed in
  `WEB_ORIGINS`. Google's start and callback run through the website (`EXPO_PUBLIC_WEB_URL`), so
  that site must be live, with its callback registered in the Google console as before.
- **Member photos** load straight from the API, so it sends `Cross-Origin-Resource-Policy:
  same-site`: keep the app and the API on the same site.
- **Push notifications are phone-only.** Email and password sign-in, Google, email codes, chat
  with typing indicators, photos, circles and the data export (as a browser download) all work.
- **It installs as an app (PWA).** `public/manifest.webmanifest` and the icons in
  `public/icons/` (made from the app icon) let Chrome, Edge and Android install it; iPhone users
  use Share → Add to Home Screen, and the You tab shows an "Install the app" row until it's
  installed. `public/sw.js` keeps only the app's own files on the device (never API responses,
  member photos or messages), so it opens fast and still opens offline. When hosting: serve over
  HTTPS, send `sw.js` and `index.html` with `Cache-Control: no-cache` (so updates reach people),
  hashed files under `/_expo/static/` and `/assets/` can be cached for a year, and serve
  `.webmanifest` as `application/manifest+json`. To force everyone onto a fresh copy after a big
  change, bump `CACHE` in `sw.js`.
- On a wide screen the app sits in a phone-width column (`src/ui/web-frame.tsx`); on a phone's
  browser it fills the screen and can be added to the home screen.

Web-only files use the `.web.tsx`/`.web.ts` suffix: `(tabs)/_layout.web.tsx` (tab bar),
`ui/action-sheet.web.tsx` (menus and confirmations, which React Native's Alert can't show in a
browser) and `lib/storage.web.ts`.
