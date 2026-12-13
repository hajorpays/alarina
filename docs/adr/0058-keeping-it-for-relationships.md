# 0058 — Keeping Alárinà for relationships, not hookups

- Status: Accepted (product owner, 2026-12-09)
- Refines: 0031 (ID verification optional), 0034 (open singles), 0046 (intentions on cards),
  0052/0057 (chats).

## Context

In Nigeria, mainstream dating apps drifted into hookup and paid ("sugar") dating. That came from
their design: strangers, photos first, endless swiping, no accountability, and easy new accounts
after a ban. Alárinà's friends-first design avoids most of this. The product owner asked for
deliberate safeguards before launch, especially as snap-style chat (0057) makes disappearing photos
easy.

## Decision

1. **A verified ID before anyone is seen or matched.**
   - `REQUIRE_ID_VERIFICATION` is now on by default in staging and production. Production refuses
     to start with it off.
   - It stays off on a developer's machine.
   - One person, one account, so a ban sticks.
2. **Photos by agreement.**
   - In match and circle chats, photos and videos are refused (`PHOTOS_NOT_AGREED`) until both
     people have said yes (`PUT /conversations/:id/photos`). Either can take their yes back.
   - Text, voice notes and stickers work from the start.
   - Friend chats and check-ins are between people who already know each other, so they're exempt.
3. **"After viewing" only by default in friend chats.**
   - Match and circle chats start with disappearing messages **off**. A visible history keeps
     behaviour accountable and gives the safety team evidence.
   - Anyone in the chat can still turn disappearing messages on. This amends 0057.
4. **Community standards in setup.** After "I'm in", singles agree to three rules:
   - Here for something real: no hookups, no sexual requests.
   - No money in dating: no paid or "sugar" arrangements, never ask for money.
   - Respect: a no is a no.

   The agreement is recorded with the time (`participant_profiles.standards_agreed_at`) and
   audited, so a warning or removal can point back to it.
5. **A report category for "Looking for sex or paid dating"** (`HOOKUP_OR_PAID`), counted apart
   from other sexual-content reports.
6. **"Be open" is earned.** Strangers can only meet strangers once someone who knows them has
   vouched: they're in a circle, or a friend's recommendation has been accepted
   (`OPEN_NEEDS_VOUCH`, on by default). Until then, the option shows locked with how to unlock it.
7. **The open intention reads as dating with intent.** It now reads "Dating with intent, to see
   where it goes" ("Seeing where it goes" on cards), not "Open to exploring".

8. **Our own photo check, on our own server** (decided 2026-12-09, hosting on Railway).
   - **The model:** an open-source nudity classifier (NSFWJS MobileNetV2, MIT licence) running on
     TensorFlow.js's WebAssembly backend in a worker thread inside the API. About 0.35 s per photo;
     the model loads once at start.
   - **Photos are never sent to anyone else.**
   - **A chat photo or video it flags** (explicit at even odds, or very likely "sexy") is stored
     `message_media.sensitive`. The recipient sees it blurred, with "This may be sensitive",
     **View** and **Report**; the sender sees it as normal.
   - **A profile photo it flags is refused.**
   - **Repeat senders:** three flagged photos from one person in 30 days raise a `safety_flags` row
     for reviewers (`GET /admin/safety-flags`). Flags are pseudonymous and carry counts only, never
     the photos. Viewing and resolving them are audited.
   - **It never stops the app working:** a check that fails or takes over 5 s lets the photo
     through unflagged.
   - **Videos:** four frames spread across the video (`ffmpeg` in the API image, read from a
     private temporary file removed straight after) go through the same check; any flagged frame
     blurs the video. Without `ffmpeg`, videos go through unchecked.
   - **Switch:** `PHOTO_SCREENING` (on; off in automated tests).

## Consequences

- People who haven't verified their ID aren't seen or matched in staging and production.
- New people can't use "Be open" on day one; they start with friends and circles.
- Tests: `conduct.e2e` (standards, the vouch rule), `circle-people.e2e` (photos by agreement),
  `snap-chat.e2e` (the photo check: blurred, repeat flag, profile refused),
  `env.spec` (ID verification refused off in production).
