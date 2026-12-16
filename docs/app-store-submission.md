# App Store submission (iOS)

Checked against Apple's App Review Guidelines and App Store Connect requirements as of December
2026. Re-read the official pages before each submission: they changed three times in 2026.

## Already in the app

| Requirement | Where |
| --- | --- |
| 1.2 user content: terms agreed before use, report, block, a way to reach us | Sign-up (terms, 18+), community standards in setup (ADR 0058), Report and Block in every chat and profile, Help (ADR 0053) |
| 1.2 filtering objectionable content | Our own photo and video check (ADR 0058); safety review queue |
| 4.8 login services | Sign in with Apple, offered above Google, email scope only (ADR 0035) |
| 5.1.1(v) account deletion in the app | You → Privacy → Delete account: immediate, no email or call needed |
| 5.1.1(v) revoke Sign in with Apple on deletion | `AppleTokensService` (needs `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` on the API) |
| Privacy policy reachable in the app | "Terms and Privacy" on sign-in and on You (`/legal` on the web app) |
| Permission prompts say why | `app.json`: photos, camera, microphone, Face ID |
| Privacy manifests | `app.json` `ios.privacyManifests`; `targets/widget/PrivacyInfo.xcprivacy` |
| Export compliance | `ITSAppUsesNonExemptEncryption: false` (only standard HTTPS on the phone) |
| 4.5.3 Live Activities, no spam | A pass countdown and a count only (ADR 0042) |
| Built with the current SDK | EAS production builds use Xcode 26 / iOS 26 SDK (required since 28 April 2026) |

## Before you submit

1. **API on Railway (production):**
   - `APPLE_SIGN_IN=apple`, plus `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` (Apple Developer → Keys → a key with Sign in with Apple enabled).
   - `APP_REVIEW_EMAIL` and `APP_REVIEW_CODE` (six digits) for the reviewers' account. Clear both once approved.
   - Build the review world (see "Review account").
2. **The web app is live** at the production domain, with `/legal` (Terms and Privacy) and a support page.
3. **Build and upload:** `eas build -p ios --profile production`, then `eas submit -p ios`.

## App Store Connect

- **Availability:** Nigeria only. ID verification uses Nigeria's NIN, so nobody elsewhere can finish setup.
- **Age rating:** answer the questionnaire honestly. Dating and Relationships: yes; user-generated content and messaging: yes; mature or suggestive themes: no. Expect **18+**, which matches the app's own 18+ rule.
- **Category:** Lifestyle (or Social Networking).
- **Privacy policy URL:** `https://<domain>/legal`. **Support URL:** `https://<domain>/support`.
- **App Privacy (the "nutrition label").** Tracking: **No**. Everything below is linked to the person and used for app functionality only, never advertising:
  - Contact info: email address, name.
  - User content: photos or videos, audio (voice notes), other user content (messages, prompts).
  - Sensitive info: relationship status, faith if given.
  - Health: genotype (asked with its own consent, never shown to anyone, ADR 0038).
  - Identifiers: user ID.
  - Other: ID verification result (the NIN check runs at Dojah; we keep the result only).
  - Location: none (state and city are typed in, not taken from the phone).
- **Screenshots:** 6.9" iPhone, from the real app with fictional people (never real members).

## Review account

Apple's reviewer signs in with `APP_REVIEW_EMAIL` and `APP_REVIEW_CODE` and lands in a separate
**review world** (`users.review_demo`):
- the reviewer ("Alex", fully set up, single, with a stock photo);
- five fictional demo men with stock photos, whose bios start "Demo profile";
- "Bayo's Circle", run by a fictional married coordinator, with all of them in it.

The review world and real members never see each other anywhere: Discover, open singles, circle
listings, matching and suggestions. Friend codes and links don't cross between them, and the review
world isn't counted in analytics. It has no NIN to check, so those accounts are exempt from ID
verification and never show an "ID verified" chip.

On the Railway API service (shell into it), after setting the two variables:

```bash
node dist/cli/app-review.js setup     # safe to run again
```

Put this in **App Review Information → Notes**:

> Sign in with the email below and the six-digit code given; no email is sent to it.
> MyAlárinà is a private, friend-powered matchmaking app for Nigeria. Members verify their identity
> with Nigeria's National Identification Number (NIN) before they can be seen or send messages.
> This review account is in a separate demo area with fictional people (stock photos), so you can
> try Discover, a circle, Interested, matches and chats without a NIN. Real members never see it.
> Report and Block are in the ••• menu of every chat and profile. Account deletion is in
> You → Privacy → Delete account.

## After approval

- Run `node dist/cli/app-review.js remove` (deletes every review-world account), then clear
  `APP_REVIEW_EMAIL` and `APP_REVIEW_CODE`.
- Keep the review world for each future update you submit: run `setup` again before submitting.
