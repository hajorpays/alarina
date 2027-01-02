# Deploying to Railway (staging)

How to put MyAlárinà on Railway from GitHub (ADR 0059). This guide sets up **staging** on Railway's
own `*.up.railway.app` addresses. Production is the same with live keys, its own project or
environment, your own domains, and the legal sign-off on cross-border transfer (ADR 0059).

## What runs where

| Railway service | From | Public address | What it does |
| --- | --- | --- | --- |
| `Postgres` | Railway template | none | The database (private network only) |
| `Redis` | Railway template | none | Job queues, rate limits, live-chat signals |
| `migrate` | settings in `infra/railway/migrate.json` | none | Release step: database roles, migrations, grants; then exits |
| `api` | `infra/railway/api.json` | none | The NestJS API, reached only over the private network |
| `app` | `infra/railway/app.json` | yes | The member app on the web (Expo web build, served by Caddy) |
| `web` | `infra/railway/web.json` | yes | Landing page, legal pages, guest matchmaker links, Google/Dojah return pages |
| `admin` | `infra/railway/admin.json` | yes | The staff dashboard |

**Why the API has no public address.** Browsers treat every `*.up.railway.app` address as a
separate site, so a session cookie set by an API on its own address would never be sent from the
app. Instead, each front end passes `/api` to `http://api.railway.internal:4000` itself, so
sign-in cookies stay first-party. The website and admin do this with a Next.js rewrite
(`API_ORIGIN`); the member app does it in its Caddy server (`API_UPSTREAM`), which also carries the
live-chat socket. Dojah's webhook reaches the API through the website's `/api`.

**Why a separate `migrate` service.** Migrations need a role that can change tables
(`alarina_migrator`). Keeping that password only on `migrate` means the running API holds nothing
stronger than the rows-only `alarina_app` role (ADR 0050).

## Before you start

- A **private** GitHub repository with this code pushed.
- A Railway account (Pro plan for point-in-time recovery on Postgres, ADR 0059).
- **Brevo SMTP** details (the same kind as local development): SMTP user, SMTP key, sender address.
- **Dojah sandbox** keys: app id, public key, secret key, widget (flow) id, and a webhook secret.
  Staging refuses the mock identity check, so the API won't start without these.
- Secrets, generated on your own computer (never pasted into chat or committed):

  ```sh
  node -e "for (const n of ['LOOKUP_HMAC_SECRET','OTP_HMAC_SECRET','FIELD_ENCRYPTION_KEY']) console.log(n + '=' + require('crypto').randomBytes(32).toString('base64'))"
  node -e "for (const n of ['APP_DB_PASSWORD','MIGRATOR_DB_PASSWORD']) console.log(n + '=' + require('crypto').randomBytes(24).toString('hex'))"
  ```

  Keep `FIELD_ENCRYPTION_KEY` and `LOOKUP_HMAC_SECRET` safe: losing them makes encrypted fields
  and email lookups unreadable.

## Step by step

1. **Project.** In Railway: New project → Empty project. In Settings, choose region **EU West
   (Amsterdam)**. Rename the environment `staging`.
2. **Database and Redis.** Add → Database → PostgreSQL, then Add → Database → Redis. Leave their
   names as `Postgres` and `Redis` (the variables below refer to them by name).
3. **Shared variables** (Project Settings → Shared Variables): `APP_DB_PASSWORD` and
   `MIGRATOR_DB_PASSWORD` from the generator above. Seal them.
4. **Five services from GitHub.** Add → GitHub repo → this repository, five times. For each one:
   - Settings → **Service name**: `migrate`, `api`, `app`, `web`, `admin`. The name matters:
     `api` becomes `api.railway.internal`.
   - Settings → **Source** → branch to deploy (for example `mvp-build` or `main`).
   - Settings → **Build**: the Dockerfile path, and under **Deploy** the health check, restart
     policy and (for `migrate`) start command, as listed in `infra/railway/<name>.json`.
     Railway retired per-service config files (`railway.json`) in favour of its newer
     infrastructure-as-code, so these values are entered on the service itself; the JSON files
     are the record of what each service should have.
   - Settings → Networking → **Generate domain** for `app`, `web` and `admin` only. Note the three
     addresses; they are used below as `<app>`, `<web>` and `<admin>` (each `https://…`).
5. **Variables** for each service (Variables → Raw editor). `${{…}}` are Railway references; type
   them as written. Seal every secret.

   **`migrate`**

   ```
   BOOTSTRAP_DATABASE_URL=${{Postgres.DATABASE_URL}}
   APP_DB_PASSWORD=${{shared.APP_DB_PASSWORD}}
   MIGRATOR_DB_PASSWORD=${{shared.MIGRATOR_DB_PASSWORD}}
   MIGRATION_DATABASE_URL=postgresql://alarina_migrator:${{shared.MIGRATOR_DB_PASSWORD}}@${{Postgres.RAILWAY_PRIVATE_DOMAIN}}:5432/${{Postgres.PGDATABASE}}
   ```

   After its first successful run, **delete `BOOTSTRAP_DATABASE_URL`** (it is the superuser).

   **`api`**

   ```
   NODE_ENV=staging
   PORT=4000
   TRUST_PROXY=true
   DATABASE_URL=postgresql://alarina_app:${{shared.APP_DB_PASSWORD}}@${{Postgres.RAILWAY_PRIVATE_DOMAIN}}:5432/${{Postgres.PGDATABASE}}
   REDIS_URL=${{Redis.REDIS_URL}}
   WEB_ORIGINS=<app>,<web>,<admin>
   WEB_BASE_URL=<web>
   LOOKUP_HMAC_SECRET=…
   OTP_HMAC_SECRET=…
   FIELD_ENCRYPTION_KEY=…
   TERMS_VERSION=2026-11-draft
   PRIVACY_POLICY_VERSION=2026-11-draft
   EMAIL_PROVIDER=brevo
   SMTP_HOST=smtp-relay.brevo.com
   SMTP_PORT=587
   SMTP_USER=…
   SMTP_PASS=…
   EMAIL_FROM_ADDRESS=myalarina@aysynclabs.com
   MATCHING_ALLOWED_PAIRINGS=WOMAN:MAN,MAN:WOMAN   # ADR 0002; empty means nobody can be paired
   VERIFICATION_PROVIDER=dojah
   DOJAH_ENV=sandbox
   DOJAH_APP_ID=…
   DOJAH_PUBLIC_KEY=…
   DOJAH_SECRET_KEY=…
   DOJAH_WIDGET_ID=…
   DOJAH_WEBHOOK_SECRET=…
   SMS_PROVIDER=none
   PUSH_PROVIDER=none
   GOOGLE_SIGN_IN=off
   APPLE_SIGN_IN=off
   ```

   Everything else has a sensible default (see `apps/api/.env.example`). Staging turns on the
   staff authenticator code and the ID check before anyone is seen.

   **`app`** (the build reads the two `EXPO_PUBLIC_` values; the server reads `API_UPSTREAM`)

   ```
   EXPO_PUBLIC_API_URL=<app>
   EXPO_PUBLIC_WEB_URL=<web>
   API_UPSTREAM=http://api.railway.internal:4000
   ```

   **`web`**

   ```
   API_ORIGIN=http://api.railway.internal:4000
   NEXT_PUBLIC_MEMBER_APP_URL=<app>
   NEXT_PUBLIC_ENV_LABEL=Staging
   ```

   **`admin`**

   ```
   API_ORIGIN=http://api.railway.internal:4000
   NEXT_PUBLIC_ENV_LABEL=Staging
   ```

6. **Deploy in order.** Deploy `migrate` and wait for "release: done." in its logs. Then remove
   `BOOTSTRAP_DATABASE_URL` from it. Then deploy `api`, wait for it to turn healthy, then `app`,
   `web` and `admin`.
7. **First super admin.** On the `api` service: ⋯ → **Shell** (or `railway ssh` from the CLI),
   then run:

   ```sh
   node dist/cli/grant-staff.js <a staff-only email address> SUPER_ADMIN
   ```

   Use an address that isn't anyone's member account (ADR 0040). Sign in at `<admin>` with an email
   code to that address and set up the authenticator app. Further staff are managed in the dashboard.
8. **Dojah.** In the Dojah sandbox dashboard, set the webhook to
   `<web>/api/v1/verification/dojah/webhook`.
9. **Check.** `<app>/healthz` and `<web>/api/v1/health/ready` answer 200; sign in to `<app>` with an
   email code; open `<admin>`.

## Afterwards

- **Every push** to the chosen branch rebuilds only the services whose files changed (the
  `watchPatterns` in `infra/railway/*.json`). `migrate` reruns whenever `apps/api/prisma/` changes;
  migrations are forward-only, so review the SQL before merging (`docs/deployment.md`).
- **If a push deploys nothing**, check that each service still has a deploy trigger (Railway's
  GitHub app must be able to see the repo). On 2026-12-20 app, api, admin and migrate had none, after
  Railway lost access to `hajorpays/alarina`; access was granted again on GitHub and one trigger per
  service (branch `mvp-build`) was added with the `deploymentTriggerCreate` API call. Until then,
  `railway redeploy -s <service> --from-source -y` deploys the latest commit (migrate first).
- `migrate` shows as stopped between runs. That's expected: it does its work and exits.
- **Rollback:** Railway → service → Deployments → an earlier one → Redeploy. A rollback doesn't
  undo a migration.
- **Your own domains later:** add them under each service's Networking (for example `app.`, `www.`,
  `admin.`), then update `WEB_ORIGINS`, `WEB_BASE_URL`, `EXPO_PUBLIC_API_URL`,
  `EXPO_PUBLIC_WEB_URL` and `NEXT_PUBLIC_MEMBER_APP_URL`, and redeploy `app` and `web` (the
  `EXPO_PUBLIC_` and `NEXT_PUBLIC_` values are fixed into their builds).
- **Google and Apple sign-in** stay off until their keys are configured (`docs/deployment.md`).
- **More than one API replica** needs sticky sessions for `/api/v1/socket` (`docs/deployment.md`).

## The staging project as built (2026-12-14)

Project `alarina`, environment `staging`, region EU West (Amsterdam), created with the Railway CLI.

| Service | Address |
| --- | --- |
| `app` | https://app-staging-191e1eb9.up.railway.app |
| `web` | stopped 2026-12-14 (owner: not needed yet); service kept, disconnected from GitHub, no deployment |
| `admin` | https://admin-staging-e4259db5.up.railway.app |

Secrets (database role passwords, `LOOKUP_HMAC_SECRET`, `OTP_HMAC_SECRET`,
`FIELD_ENCRYPTION_KEY`) were generated locally and sent straight to Railway; they exist nowhere
else. `migrate` has run once with the bootstrap URL, which was then removed.

**Without the website (2026-12-14).** `WEB_BASE_URL` and the app's `EXPO_PUBLIC_WEB_URL` point at
the app address, so email links and the Dojah ID check go through the app's `/api`. Dojah's
webhook is `<app>/api/v1/verification/dojah/webhook`. Pages that only the website serves don't
work until it is back: legal pages (`/legal`), friend-code links (`/f/`), guest matchmaker pages
(`/help-a-friend`, `/g/`, `/t/`). The friend set-up page (`/s/`, ADR 0055) has been in the app's
web build since 2027-01-02. To bring the website back:
reconnect `web` to GitHub, deploy, and set both addresses back to the website.
