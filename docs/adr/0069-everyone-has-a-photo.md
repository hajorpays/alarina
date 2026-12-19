# 0069 — Everyone has a photo

- Status: Accepted
- Date: 2026-12-18
- Refines: 0027 (photos after mutual approval), 0031, 0034 (photo required to finish setup), 0036 (friend chats), 0048 (recommenders only)

## Context

The product owner found a friend ("AY", a married recommender) showing with no picture. They decided that a photo is compulsory for everyone, and that nobody may ever see someone without one.

Until now only singles had to add a photo, at setup. Recommenders could skip it. Their photo also never showed in friend chats, because that route required an active matchmaking profile.

## Decision

1. **Everyone adds a photo first.** Any signed-in account without a main photo that shows sees one full-screen step, "Add your photo", over the whole app. It offers Choose a Photo, Take a Photo and Sign Out. The app screens underneath stay put, so an opened link is waiting once the photo is in. `GET /auth/me` returns `hasPhoto`: a main photo exists and photo sharing is on.
2. **Anyone can upload a photo.** Uploading no longer needs matchmaking. Without matchmaking, the photo lives on a bare participant profile: `ONBOARDING` with no preferences and never activated, reported as `NOT_STARTED`. The seed already did this for coordinators. Starting matchmaking later fills that profile in. A photo-only profile never counts as having joined matchmaking (`joined()`): onboarding answers, Trusted Circle and the disclosure preview still answer `PARTICIPATION_NOT_STARTED`. Leaving matchmaking (including changing to married or engaged) keeps the main photo and its sharing consent, and deletes the rest. Pilot numbers count activations, so they are unaffected. The usual photo checks still apply: JPEG only, size limits, screening for sexual content.
3. **Adding your photo agrees that it shows** wherever your name does; the screen says so. Upload grants `PROFILE_PHOTO_DISCLOSURE` if it isn't already on. Deleting every photo withdraws it and brings back step 1.
4. **Your face shows wherever your name does.** Besides the matchmaking routes (0027, 0031–0034), a person's main photo (position 0 only) is visible to:
   - their friends;
   - their coordinator, and the people in circles they run;
   - anyone they share an open chat with.

   Never across a block, never once photo sharing is off, never if the account isn't active. Friend chats show recommenders' photos too.
5. **People without a face are never listed** (`HAS_FACE`):
   - other people's friends lists and friend requests;
   - chat lists (check-in groups excepted);
   - a coordinator's circle members and requests;
   - every person card.

## Consequences

- Existing accounts without a photo, including seeded recommenders, are hidden from others until they sign in and add one.
- Integration tests give each account a photo on first sign-in (`giveFace`), unless a suite opts out with `face: false`.
- Matchmaking photo rules are unchanged. A single's extra photos still follow Discover and "Friends can see my photos"; only the main photo is opened up.
