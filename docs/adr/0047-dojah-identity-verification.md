# 0047. Dojah for identity verification (NIN + selfie), sandbox first

Date: 2026-12-05 · Status: Accepted

## Context

ADR 0008 picked Smile ID, but it is sales-led and priced for larger volumes. ADR 0046 needs a
real check before members can message a match. The product owner asked for the simplest and
cheapest provider for a new app. Dojah offers self-serve sign-up, a free sandbox, per-call pricing
from a prepaid wallet, and a hosted flow (EasyOnboard) that takes the NIN and a liveness selfie on
its own pages.

## Decision

- `VERIFICATION_PROVIDER=dojah` selects Dojah. Keys: `DOJAH_APP_ID`, `DOJAH_PUBLIC_KEY`,
  `DOJAH_SECRET_KEY`, `DOJAH_WIDGET_ID`, `DOJAH_WEBHOOK_SECRET`; `DOJAH_ENV` is `sandbox`
  (never charges) or `live`. Production refuses `sandbox`; deployed environments need the
  webhook secret. The mock stays for development and tests.
- **Starting:** `/verification/start` (consent first, unchanged) returns a link to our own launch
  page, `GET /verification/dojah/launch/:reference`. It holds only public values (app id, public
  key, flow id) and our random reference, loads Dojah's widget under a strict CSP, and works only
  while that attempt is pending. The NIN and selfie go straight to Dojah; Alárinà never sees them
  or any image link.
- **Results are always fetched, never taken from a webhook body.** Dojah's webhook
  (`POST /verification/dojah/webhook`) must carry a valid `x-dojah-signature` (HMAC-SHA256 of
  the raw body with the webhook secret); it only tells us which reference to look up, and we then
  call Dojah's API with our secret key. Checking `/verification/status` while an attempt is
  pending does the same lookup (at most every 10 seconds per attempt), so results arrive where
  the webhook can't reach us, such as local development.
- **Mapping** (`normaliseDojah`): a Completed flow with an overall pass and no failed ID or selfie
  step is a match; a failed ID or selfie step is no match; anything else goes to a reviewer, never
  straight to failure (§6.5 A). Ongoing, Pending and Abandoned are not final. The date of birth
  and NIN are compared and hashed in memory as before (ADR 0014); only the outcome, flags, a keyed
  hash and the reference are stored.
- Signed provider callbacks are exempt from the app-header CSRF check (`@ExternalCallback()`)
  because they authenticate themselves.

## Consequences

- One migration adds `DOJAH` to `VerificationProvider`.
- The pilot can verify for real once the business is approved for live keys (CAC documents,
  director ID, use case, NDPA agreement) and the wallet is funded. Switching is only the keys and
  `DOJAH_ENV=live`.
- Not confirmed from Dojah's docs and to be checked in the sandbox: that the widget runs against
  sandbox keys, and exactly where the date of birth sits in a NIN result. If the date of birth is
  missing, results go to a reviewer rather than passing.
- ADR 0008's Smile ID remains a possible later provider behind the same interface.

> 2026-12-21: the ID check is hidden in the app for now (owner): `ID_CHECK = false` in `apps/mobile/src/lib/config.ts` hides "Verify your ID", the ID check step, every "ID verified" chip, the "Verified ID only" Plus filter and the Help topic; `/verify` sends people to the You tab. It is meant to return later, likely as a paid verified tick. The server is unchanged (`VOUCHED_LAUNCH` already makes the vouch replace the ID checks).
