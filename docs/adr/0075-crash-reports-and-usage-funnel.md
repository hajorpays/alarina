# 0075: Crash reports (Sentry) and an anonymous usage funnel (PostHog)

- Status: Accepted (owner, 2026-12-24)
- Refines: 0018 (privacy-safe analytics; it anticipated a hosted error service behind `ErrorReporter`)

## Context

The owner wants to see where people drop off (sign-in, photo, setup, first Interested, first
message) and to hear about failures without waiting for someone to write to Help. The app holds
dating, faith, genotype and private messages, so both tools must collect as little as possible.

## Decision

1. **Sentry for failures**, in the phone app (`@sentry/react-native`) and the API (`@sentry/node`).
   Errors only: no tracing, profiling, session replay or feedback widget. Nothing personal:
   `sendDefaultPii` off; the user, request URL/headers/cookies/body are removed from every event;
   console and HTTP breadcrumbs are dropped; link tokens, codes, bearer tokens, email addresses and
   long ids are scrubbed from any text; database error messages are dropped (they can quote a
   failed query's values). The API reports through the existing `ErrorReporter` (only real 500s),
   with the route template, never the raw URL. Use Sentry's **EU** data region.
2. **PostHog for the funnel**, in the phone app (and since 2026-12-29 the web app, item 5), on PostHog's **EU** cloud. Anonymous: a random
   id per install, never identified with an account (`personProfiles: 'never'`), reset on sign-out
   so two people on one phone are never linked; no IP location (`disableGeoip`). No session
   recording and no automatic tap capture. Screens are recorded as route patterns ("/chat/[id]"),
   never their ids. A short list of events, with labels and numbers only, never content:
   `sign_in_started` (method), `sign_in_code_sent`, `signed_in`, `photo_added` (main), `photo_refused`
   (the refusal code, e.g. NO_FACE), `setup_step_viewed` (step name and number, never the answer),
   `setup_completed` (open / join / start), `interested_sent` (matched, from where),
   `message_sent`, `invite_shared` (moment, result). Plus PostHog's app opened/installed events.
3. **Your choice.** Privacy & Data has **Share app usage** (on by default, shown only in builds with
   PostHog set up); turning it off opts out at once and is remembered on the phone.
4. **Off until configured, never in development.** Phone: `EXPO_PUBLIC_SENTRY_DSN`,
   `EXPO_PUBLIC_POSTHOG_KEY` (EAS environment variables; both are public client keys). API:
   `SENTRY_DSN` on Railway. Source maps upload only once `SENTRY_AUTH_TOKEN` (plus `SENTRY_ORG`,
   `SENTRY_PROJECT`) is set in EAS and `SENTRY_DISABLE_AUTO_UPLOAD` is removed from `eas.json`.
5. **The web build** (Expo web, owner 2026-12-29) sends both under the same rules, with the browser
   SDKs (`telemetry.web.ts`: `@sentry/browser`, `posthog-js`). PostHog keeps its random id in
   localStorage (no cookies), honours Do Not Track, loads no scripts from PostHog
   (`disable_external_dependency_loading`), sends no surveys, flags, heatmaps or click capture, and
   every URL, referrer and page title is removed from each event before it is sent: the page is
   always the route pattern. Sentry drops release-health sessions and click breadcrumbs. The keys
   are build arguments of the `app` service (`EXPO_PUBLIC_SENTRY_DSN`, `EXPO_PUBLIC_POSTHOG_KEY`);
   the Caddy CSP allows only `https://*.ingest.de.sentry.io` and `https://eu.i.posthog.com` to be
   reached. Web stack traces stay minified for now (no source-map upload from Railway, so no
   write token sits on a server).
6. **Disclosure.** The Privacy Notice lists app usage and crash reports (section 2), the face check
   (section 6) and PostHog and Sentry as providers (section 7). The App Store privacy label gains
   Diagnostics → Crash Data and Usage Data (not linked) before the first build with keys is submitted.
7. **Failures that don't crash** (2027-01-01; photos couldn't be added on the website and nobody was
   told, because the app had caught the failure). Three are now reported: a block by our own
   security rules (`blocked_by_rules`, web: the rule and the kind, e.g. "connect-src · blob", never
   the address; a browser extension's doing is left out), a picked photo, video or voice note that
   can't be read back to upload (`upload_unreadable`), and any unexpected error the app shows as
   "Something went wrong" (`errorMessage`). The first two carry a name, the page's pattern and short
   labels only. A lost connection, a refusal by the API and a photo the browser can't open stay quiet.
   `pnpm --filter @alarina/mobile check:upload` adds a photo on the built app under the Caddyfile's
   own rules; the dev server doesn't have them. Run it before releasing a change to either.

## Consequences

- The funnel shows drop-off by step and screen, never by person; nobody can be looked up in it.
- Without identification, a reinstall counts as a new install, and cross-device journeys aren't
  joined. That is the price of not linking usage to accounts.
- A data-processing agreement with each provider should be in place before keys are added.
