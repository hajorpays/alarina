# MyAlárinà — native app (iOS + Android)

Expo SDK 58 + Expo Router. It follows the Apple Human Interface Guidelines on both platforms (ADR 0025). It is a client of the same `/api/v1` backend; every rule and permission check lives in the API.

## Run it

1. Start the backend from the repo root: `pnpm db:up`, then `pnpm dev`.
2. Here, run `npx expo start --lan`.
3. Open it:
   - On a phone: install **Expo Go** and scan the QR code (same Wi-Fi as this machine; allow ports 4000 and 8081 through the firewall).
   - In a simulator: press `i` (iOS, macOS only) or `a` (Android emulator).
4. Sign in with any email. In development the code is in the API's dev outbox: `GET http://localhost:4000/api/v1/dev/email-outbox`.

The app finds the API automatically in development. Set `EXPO_PUBLIC_API_URL` / `EXPO_PUBLIC_WEB_URL` for staging or production (see `.env.example`).

## Layout

- `src/theme/`: HIG tokens. iOS system colours (light/dark), the type ramp, the spacing grid and radii. The tint is the brand coral.
- `src/ui/`: the component layer. Inset grouped `Section`/`Row`, capsule `Button`, `Field`, `ChoiceRow`, SF Symbols `Icon` (Material Symbols on Android), action sheets and haptics.
- `src/lib/`: the API client (Bearer token kept in Keychain/Keystore), session provider, formatting.
- `src/app/`: routes. `sign-in`, plus `(app)` with native tabs (Home, Introductions, Messages, You), and the `nominate` and `edit-name` sheets.

## Not in the app yet

These open the web app for now: onboarding, privacy settings, Trusted Circle, verification, support. Push notifications aren't built. Messages refresh every 5 s; realtime isn't connected. Network referrals and "suggest two friends" aren't built either. The app icon and splash are still Expo placeholders.

## Checks

`pnpm --filter @alarina/mobile typecheck` · `npx expo-doctor` · `npx expo export --platform ios|android`

## What's in the app

Every member feature is native: sign-in, home, nominations, the ten-step private onboarding (`/onboarding/[step]`), matchmaking settings (pool opt-in/pause/off, disclosure preview, credibility), identity verification, recommendations (received and written), trusted circle, privacy and data (export, permissions, requests, account deletion), introductions, live messaging, "suggest two friends", network referrals, asking a matchmaker for help, and blocked people. Staff and admin tools stay on the web.

## Live messaging

Conversations use the same Socket.IO signals as the web (ADR 0017): a single-use ticket from `POST /realtime/ticket` with the Bearer session, `websocket` transport, and disconnection while the app is in the background. The socket carries signals only; text is always fetched over REST. A slow refresh remains as a fallback.

## Push notifications (ADR 0026)

1. `npx eas-cli@latest init` to create the EAS project (this writes `extra.eas.projectId` into `app.json`).
2. Build a development build (`eas build --profile development`). Expo Go on Android can't receive push.
3. On the API, set `PUSH_PROVIDER=expo` (and optionally `EXPO_ACCESS_TOKEN`).

Until then, the switch under Privacy and Data shows as unavailable and nudges go by email. Every push says only "MyAlárinà — You have an update." and carries no data.

## Icons

`assets/images/*` are rendered from the brand mark in `apps/web/src/app/icon.svg`: the iOS icon, the Android adaptive layers and monochrome, the notification icon and the splash.
