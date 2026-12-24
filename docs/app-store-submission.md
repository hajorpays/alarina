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
| Privacy manifests | `app.json` `ios.privacyManifests` (UserDefaults, file timestamps, boot time, disk space: React Native's own uses); `targets/widget/PrivacyInfo.xcprivacy` |
| Export compliance | `ITSAppUsesNonExemptEncryption: false` (only standard HTTPS on the phone) |
| 4.5.3 Live Activities, no spam | A pass countdown and a count only (ADR 0042) |
| 2.1 no offers that can't be bought | A phone build without RevenueCat keys shows no Plus at all, even with the paywall on (`lib/plus.ts`) |
| 2.2 not a beta | No "pilot", "beta" or "coming soon" in the app or the legal pages (audit 2026-12-20) |
| 5.1.1(viii) no data about people that doesn't come from them | "Set up their profile" (ADR 0055) is hidden on iPhone and its screen sends iPhones back to Add a Friend; it stays on the web and Android (owner, 2026-12-21) |
| Support page | `https://myalarina.com/support` (`public/support.html`): Help, emails, report/block, deletion, cancelling Plus |
| Built with the current SDK | EAS production builds use Xcode 26 / iOS 26 SDK (required since 28 April 2026) |

## Before you submit

1. **API on Railway (production):**
   - `APPLE_SIGN_IN=apple`, plus `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` (Apple Developer → Keys → a key with Sign in with Apple enabled).
   - `APP_REVIEW_EMAIL` and `APP_REVIEW_CODE` (six digits) for the reviewers' account. Set on 2026-12-21: the address is `appreview@myalarina.com` (no inbox needed: nothing is emailed to it); the code is only in Railway (api → Variables). Clear both once approved.
   - Build the review world (see "Review account").
2. **The web app is live** at https://myalarina.com, with `/legal` (Terms and Privacy) and `/support`.
   The inboxes **support@myalarina.com** and **privacy@myalarina.com** must exist and be read (1.2: a way to reach you).
3. **Sign in with Apple's email relay:** Apple Developer → Certificates, IDs & Profiles → Services → Sign in with Apple for Email Communication: register the sending domain and address (`myalarina@aysynclabs.com`, with SPF/DKIM). Otherwise email to people who chose Hide My Email bounces.
4. **Build and upload:** `eas build -p ios --profile production`, then `eas submit -p ios`.

## App Store Connect

- **Availability:** Nigeria only (the launch market; circles, states and cities are Nigerian).
- **Age rating:** answer the questionnaire honestly. Dating and Relationships: yes; user-generated content and messaging: yes; mature or suggestive themes: no. Expect **18+**, which matches the app's own 18+ rule.
- **Category:** Lifestyle (or Social Networking).
- **Privacy policy URL:** `https://myalarina.com/legal/privacy`. **Support URL:** `https://myalarina.com/support`.
- **App Privacy (the "nutrition label").** Answered 2026-12-21. Collects data: **Yes**. Tracking: **No** for every type. Every type is linked to the person and used for **App Functionality** only (Product Interaction also **Analytics**), never advertising, marketing or personalisation:
  - Contact Info: Name; Email Address.
  - Health & Fitness: Health (genotype, optional, its own consent, never shown, ADR 0038).
  - Location: Coarse Location (state and city typed in; no GPS).
  - Sensitive Info: gender preference; faith if given.
  - Contacts: the in-app friends list (a social graph; never the phone's address book).
  - User Content: Emails or Text Messages (chats); Photos or Videos; Audio Data (voice notes); Customer Support (Help); Other User Content (bio, prompts, like notes, reports).
  - Identifiers: User ID; Device ID (the push token).
  - Usage Data: Product Interaction.
  - Other Data: date of birth, gender, relationship status, intentions, lifestyle answers, ID-check result.
  - Not collected: phone number, address, financial info, precise location, browsing/search history, advertising data.
  - **Once Sentry and PostHog keys are in the build (ADR 0075), update the label before that build is submitted:** Diagnostics → Crash Data (App Functionality, **not linked** to the person, not tracking); Usage Data → Product Interaction also collected **not linked** (Analytics; PostHog uses a random per-install id, never the account). Until then: no crash/performance/diagnostics collected.
  - When Plus is sold in the app: add Purchases → Purchase History (App Functionality, linked, not tracking).
- **Screenshots:** 6.9" iPhone, from the real app with fictional people (never real members).

## Review account

Apple's reviewer signs in with `APP_REVIEW_EMAIL` and `APP_REVIEW_CODE` and lands in a separate
**review world** (`users.review_demo`):
- the reviewer ("Alex", fully set up, single, with a stock photo);
- five fictional demo men with stock photos, whose bios start "Demo profile";
- "Bayo's Circle", run by a fictional married coordinator, with all of them in it.

The review world and real members never see each other anywhere: Discover, open singles, circle
listings, matching and suggestions. Friend codes and links don't cross between them, and the review
world isn't counted in analytics. The ID check is hidden in the app for now (`ID_CHECK`), and the
review accounts are exempt from it anyway.

The review address is never locked out: the code-request limits (resend wait, hourly and daily caps)
don't apply to it, and a second reviewer asking for a code doesn't cancel the first one's. A wrong
code still counts, and a code still expires after 5 minutes.

On the Railway API service (shell into it), after setting the two variables:

```bash
node dist/cli/app-review.js setup     # safe to run again
```

Put this in **App Review Information → Notes**:

> Sign in with the email below and the six-digit code given; no email is sent to it, and the
> code works as many times as you need, on any number of devices.
>
> MyAlárinà is a private, friend-powered matchmaking app for Nigeria. Nobody can browse strangers:
> a single is seen only after a recommender the team has approved vouches for them, by bringing them
> into their private circle. There are no public profiles, no swiping, and declines are never shown.
>
> This review account is already vouched for and sits in a separate demo area with fictional people
> (stock photos; their bios start "Demo profile"). Real members never see it. You can try Discover,
> Bayo's Circle, Interested, matches and chats straight away.
>
> Report and Block are in the ••• menu of every chat and profile. Account deletion is in
> You → Privacy and data → Delete my account. Support: https://myalarina.com/support

## After approval

- Run `node dist/cli/app-review.js remove` (deletes every review-world account), then clear
  `APP_REVIEW_EMAIL` and `APP_REVIEW_CODE`.
- Keep the review world for each future update you submit: run `setup` again before submitting.
