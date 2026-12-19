# 0070: Add friends by QR or link, not by typing codes

- Status: Accepted
- Date: 2026-12-18
- Refines: 0032 and 0041 (friend codes), 0045 (invite links), 0056 (friends first)

## Context

The product owner doesn't like friend codes: reading eight characters aloud and typing them in feels dated. They want something modern. People mostly add friends who are standing next to them or chatting on WhatsApp.

## Decision

1. **Your QR.** On "On MyAlárinà", Add a Friend shows your own QR code with your photo in the middle and your name underneath. The QR encodes your friend link (`/f/<code>`), so any phone camera can read it too. It is drawn with dots and rounded corners and uses high error correction, so the photo in the middle doesn't stop it scanning.
2. **Scan.** A full-screen camera (`expo-camera`, QR only) sends the friend request the moment it reads a friend's QR. Nothing about who you scanned is kept on the phone. A circle's join link scanned here opens that circle's link, as if it had been tapped.
3. **Share Link.** Sends your friend link on WhatsApp or anywhere. Whoever taps it lands on Add a Friend with one "Send Friend Request" button.
4. **Paste a Link.** Reads a friend's link from the clipboard and sends the request.
5. **No visible codes.** The 8-character code stays only inside the link and the QR. Nobody reads it, types it or sees it. "New QR" replaces it, so old QRs and links stop working while existing friends stay friends. The API is unchanged: `POST /friends/requests { code }`.
7. **Getting the app from a link.** A friend, circle or pass link opened on a phone without the app leads with that phone's store ("Get MyAlárinà on Google Play" or "on App Store"), with "I have the app: Open It" underneath. The page never jumps to the store on its own, so someone with the app whose link opened in a browser doesn't lose it.
   - **Android:** the Google Play button carries the link in Play's install referrer (`referrer=link=f/ABCD1234`). After installing, the app reads it once (`expo-application`), holds it in memory like any link opened before signing in, and opens it after sign-up. No second tap. Google Play sees the link, as it would any shared link sent through its store.
   - **iPhone:** the App Store can't pass a link through an install, so someone new taps the link again.
   - The live site (myalarina.com) is the member web app: a shared link opened in a phone's browser shows this as a full screen before anything else, with "Continue on the Web" always there; the link is held in memory and opens after signing in. On a computer the web app opens as before.
   - Store buttons appear once `EXPO_PUBLIC_APP_STORE_URL` and `EXPO_PUBLIC_PLAY_STORE_URL` are set on the `app` service (they're baked into its build; the Next.js site reads the `NEXT_PUBLIC_` versions). Until then it says the app is coming soon.
6. **Unchanged.**
   - There is still no search, so nobody can find you without your QR or link.
   - You're friends only once both people agree.
   - Declining stays silent.
   - Contacts are never uploaded or matched (ADR 0009).

## Consequences

- Scanning needs a new app build, because `expo-camera` is a native module. Older builds hide the Scan button and keep Share Link and Paste a Link.
- The camera permission text now mentions scanning a friend's QR.
- The web page behind a friend link no longer shows the code.
- The Play Store hand-off also needs a new app build (`expo-application`). Older builds ignore it.
