# ADR 0025 — Native mobile app (Expo) and its session transport

**Status:** Accepted · **Date:** 2026-11-16 · Builds on ADR 0011 (sessions), ADR 0023 (email-first)

## Context

The product owner wants Alárinà as a mobile app that runs on Android and iOS, and wants it to follow Apple's Human Interface Guidelines, with the same iOS look on both platforms. Today it is a Next.js web app installed as a PWA.

Two routes were considered:

- **Wrap the web app** (Capacitor). This is faster, but it never feels native, and Apple's review may reject a thin web wrapper.
- **A native app** in React Native/Expo. It gets real iOS controls (SF Symbols, native tab bar, sheets, haptics) and ships to both stores.

The product owner chose the native app.

The API authenticates with an httpOnly session cookie (ADR 0011). That fits browsers, but a native app shouldn't depend on the platform's cookie jar: its behaviour differs between iOS and Android, and the `Secure` flag interacts with local development.

## Decision

- **`apps/mobile`** is a new Expo (SDK 58, Expo Router) app in the monorepo. It uses `@alarina/shared` for types and validation, and the same `/api/v1` backend. It is a client only: all business rules, consent and authorisation stay in the API.
- **The web app stays.** It remains the staff and admin surface and a fallback for members. Member features move to the native app screen by screen.
- **Session transport:**
  - The app sends `x-alarina-client: native` instead of `web`.
  - On `POST /auth/otp/verify` and `POST /invitations/accept`, the API then **returns the session token once in the response body** and sets no cookie. Web clients never receive the token in a body.
  - The app keeps the token only in the device keychain/keystore (`expo-secure-store`), never in AsyncStorage or logs. It sends `Authorization: Bearer <token>`.
  - The guard prefers a present `Authorization` header and **does not fall back to the cookie** when that header is malformed or invalid.
  - Bearer tokens are the same server-side sessions: only the SHA-256 hash is stored, with the same expiry, idle timeout, suspension check, revocation, device list and sign-out-everywhere.
  - The CSRF guard accepts either client value. State-changing requests still need the header.
  - CORS now allows the `Authorization` header. Native requests send no `Origin`, so CORS doesn't apply to them.
- **Design system:** iOS HIG on both platforms. That means the system font (SF Pro on iOS), the HIG type ramp, iOS system colours with light/dark variants, grouped inset lists, large-title navigation, native tab bar, SF Symbols on iOS, 44pt minimum touch targets and haptics on key actions. Android gets the same look, with its own back gesture and system font.

## Consequences

- A token in the response body could be read by script on the web origin. That is why the API returns it only when the native header is sent. An XSS attacker who can already call the API as the user could set that header, but they would still need a fresh sign-in code to get a token. CSP stays strict.
- Realtime (ADR 0017) already uses short-lived tickets from an authenticated request, so it works with Bearer auth. Native sockets send no `Origin`, which the adapter already permits.
- Push notifications are not part of this ADR. The app shows in-app updates only. Push will need its own ADR covering discreet lock-screen wording (CLAUDE.md §6.12).
- Store builds need an Apple Developer account, a Google Play account and EAS configuration (external).
