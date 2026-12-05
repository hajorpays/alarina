# ADR 0026 — Discreet push nudges for the native app

**Status:** Accepted (sends once an EAS project and `PUSH_PROVIDER=expo` are configured) · **Date:** 2026-11-16 · Builds on ADR 0019 (out-of-app nudges), ADR 0023 (email-first), ADR 0025 (native app)

## Context

The native app (ADR 0025) can receive push notifications, which are free to send and more reliable than email for "something is waiting for you". CLAUDE.md §6.12 requires lock-screen notifications that never reveal dating status, match details or private relationship information. ADR 0019 already defines one generic nudge text, quiet hours, a cap and a transactional outbox.

## Decision

- **Push is a third channel in the existing outbox.** No new notification kinds, no new triggers. When an outbox row is processed, the API tries push first. If the person has no registered phone, or the provider fails, it falls back to email (SMS stays off under ADR 0024). Quiet hours, the per-kind preferences and the caps (one per two hours, three per day) apply to every channel.
- **One generic text, nothing else.** Every push is `Alárinà — You have an update.` (`NOTIFICATION_PUSH`). There is **no data payload**: no user id, introduction id, name or kind. The app fetches details only after it opens, behind the normal session. The Android channel `updates` uses private lock-screen visibility, and iOS badges are not requested.
- **Provider:** Expo's push service (`PUSH_PROVIDER=expo`, optional `EXPO_ACCESS_TOKEN`). It relays to APNs/FCM and sees only the device token and the generic text. `PUSH_PROVIDER=mock` is for development and tests and is refused in staging/production. `none`, the default, disables push. The provider is behind the `PUSH_PROVIDER` interface, so APNs/FCM can be used directly later.
- **Device tokens** (`push_devices`):
  - Each token is tied to the **session** that registered it and is deleted when that session is revoked, signed out everywhere, expired or purged (cascade). A token from a signed-out phone can never receive a nudge for the account.
  - Each token is stored AES-256-GCM encrypted with a SHA-256 hash for uniqueness. Re-registering moves the token to the newest session.
  - Tokens the provider reports as `DeviceNotRegistered` are removed.
  - Endpoints: `POST /notifications/push-devices`, `DELETE /notifications/push-devices/current`. Both are session-authenticated, and the CSRF header is required.
- **Permission is asked in context, never at launch.** The person turns notifications on under Privacy and Data → Updates outside the app. Turning it off unregisters this phone and is remembered on the device.

## Consequences

- Push needs an EAS project id in `app.json` (`extra.eas.projectId`) and a development or store build. Expo Go on Android cannot receive push. Until both exist, the app shows the switch as unavailable and email nudges continue.
- Tests use the mock provider (`test/notifications.e2e-spec.ts`, "push nudges"): delivery, fallback to email on provider failure, removal of invalid tokens, and removal on sign-out.
