# 0035. Sign in with Apple, a phone-video welcome, a discreet widget, comeback reminders and an app tour

- Status: Accepted (built; the widget and Apple sign-in still need a device build to verify)
- Date: 2026-12-02
- Refines: [0029](0029-password-and-google-sign-in.md) (sign-in), [0026](0026-push-notifications.md) and [0019](0019-out-of-app-notifications.md) (nudges), [0023](0023-email-first-sign-in.md) (codes).

## Context

The product owner asked for a more modern first impression and for more reasons to come back:
- a welcome screen that shows the real app in a phone, playing on a loop;
- Sign in with Apple, placed above Google;
- a home-screen widget, so the app is more than an icon;
- a scheduled reminder when someone hasn't opened the app for a while;
- a guided tour;
- no step that sends people out of the app, for example "tap a link to verify your email".

## Decision

### Never out of the app to verify
- Every proof of an email is a six-digit code typed into the app (ADR 0023): sign-up, password reset,
  guest matchmakers. The code email contains no link. This stays the rule for any new flow.
- Apple sign-in uses Apple's own sheet. Google uses the system sign-in sheet
  (`ASWebAuthenticationSession`), which stays inside the app.
- Links remain only where there is no app account yet: an invitation to someone who has never
  joined, and a guest matchmaker's private status page.

### Sign in with Apple
- Mobile: `expo-apple-authentication`, iPhone only, first in every list. Only the `email` scope is
  requested; no name. The app makes a random nonce, sends Apple its SHA-256, and sends the server the
  nonce itself.
- Server: `POST /api/v1/auth/apple/native` checks the identity token itself, without a new
  dependency (`node:crypto`):
  - the RS256 signature, against Apple's published keys (cached for an hour);
  - the issuer and audience (`APPLE_AUDIENCES`);
  - the expiry and the nonce.
- Accounts are matched in the same way as Google:
  - by the linked Apple id (stored as an HMAC in `users.apple_sub_hash`), then by verified email;
  - Apple often omits the email after the first sign-in, and the linked id is then enough.
- A new account waits for the person's own 18+ and Terms consent
  (`POST /auth/apple/native/complete`). This reuses the pending sign-in table, which now has a
  `provider` column.
- Erasure clears the link. `APPLE_SIGN_IN` is `off`, `mock` or `apple`; mock is refused in staging
  and production, and so is Expo Go's bundle id as an audience.

### The welcome screen
- A looping recording of the real app plays in a clean phone frame, flat, with no glow or gradient.
  The recording is the web build in light mode, using fictional demo members.
- It tells the privacy story, so it never reads as a generic swipe app. The loop (about 45 s) shows:
  - your circles, each marked "You're shown";
  - a circle's "Your privacy here", switching "Show me in this circle" off;
  - a circle you haven't joined, which you can only look around with a 24-hour visitor pass;
  - Discover, where everyone is vouched for by a coordinator; a swipe right, then a "not now";
  - a circle member who likes you, a mutual match, and a private chat.
- The headline under the phone is the caption. It changes with each scene and speaks to the viewer
  as "you", in big type with the key words bright and the rest grey, under stories-style progress
  bars: "Your friends bring you into circles.", "Hide yourself in any circle, any time.", "No pass,
  no peeking. Visitors need one.", "Only people your circles vouch for.", "Your 'not now' is never
  shown.", "You both say yes before you connect.", "Just the two of you. Not even your
  matchmaker." Nothing covers the app, and it's flat (no colour, gradient or glow). The timings
  live in `features/phone-demo.tsx` and must be re-timed whenever the recording is re-made.
- Open singles ("Be open") is left out on purpose: the circles are the selling point.
- The end crossfades into the start.
- Files: `assets/video/app-demo.mp4` (about 3 MB, 45 s) and its poster image. It is muted and mixes
  with other audio. With reduced motion it stays still.
  The recording and its poster were deleted on 2026-12-20 (owner): unused since the screens were drawn in code.
- **Revised 2026-12-04 (owner):** the web recording is replaced by the four main screens
  (Discover, Circles, Chats, You) drawn in code in the app's style, each animating one privacy
  moment ("Not now" is never shown; hidden until you show yourself; you both say yes; nobody can
  search for you), with a floating badge per screen and a slow 3D tilt. Four captions, about 6 s
  each. The video files are no longer used.
- **Redrawn 2026-12-19 (owner):** the four screens follow the current app: the tab icons, Discover's Not Now / Interested / Later, Circles with "Your friends' circles", the WhatsApp-style Chats list (ADR 0068) and today's trust chips.
- **Moved behind a link 2026-12-20 (owner):** the welcome screen now shows a silent clip of a couple in a park behind the words (docs/brand.md › Welcome video); the four screens open full screen from "See How It Works". Setting `WELCOME` to `'demo'` in `sign-in.tsx` brings back the phone on the welcome screen.

### The widget (iOS, `@bacons/apple-targets`, `targets/widget`)
- **Discreet by design (§6.12):** counts only, never a member's name or photo, and nothing about a
  match. The lock-screen versions say "Updates", not the app's name.
- **Sizes:**
  - small: a big "new for you" count;
  - medium: the greeting plus tappable counts for Discover and unread chats;
  - lock screen: circular, rectangular and inline.
- **Data:** the app writes `{ signedIn, fresh, unread, open }` to the App Group
  `group.ng.alarina.app` each time it comes to the front, and clears it on sign-out.
- **Needs a development or EAS build.** It does nothing in Expo Go.

### Comeback reminders
- **Local notifications** scheduled by the phone itself; no server is involved. Each time the app
  opens, it reschedules two: in 3 days and in 7 days, both at 7 pm local time.
- **Text:** generic ("It's been a few days. Take a look." / "Still here when you're ready."). It
  is true without claiming anything happened.
- **When they don't run:** only with notification permission, never after the person turns
  notifications off, and cancelled on sign-out. Tapping one opens Discover.

### The tour
- **What it does:** a spotlight on the real screens, moving across the tabs:
  - swipe;
  - tap;
  - Circles;
  - Chats;
  - Be open;
  - done, with an optional "Nudge me now and then" that asks for notification permission.
- **When it shows:** once per phone, the first time Discover has someone to show. You can take it
  again from You → Take the tour. It never collects anything.

## Consequences

- Apple sign-in needs the Sign in with Apple capability on the App ID, and `ios.appleTeamId` in
  `app.json` for the widget target to sign.
- The widget's Swift has not been compiled yet. Expo can't generate iOS projects on Windows, so the
  first macOS or EAS build is its first compile.
- The demo video must be re-recorded when the main screens change. It was made by driving the web
  build with headless Chrome (screencast frames, then ffmpeg); that script is not in the repo yet.
