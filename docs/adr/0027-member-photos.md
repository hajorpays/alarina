# ADR 0027 — Member photos, shown only after mutual approval

- **Status:** Accepted
- **Date:** 2026-11-16
- **Refines:** ADR 0005 (staged disclosure), CLAUDE.md §6.3, §6.4 (optional photographs), §7 (file storage)

## Context

The product owner wants the app to feel like a modern dating app, and real faces are central to that. Alárinà's core promise is that a suggestion never reveals a name or photo (ADR 0005, stage 1). Marketing screens use licensed stock photos of models (see `docs/brand.md`); members' own photos are a separate thing and need their own consent and access rules.

## Decision

1. **One optional photo per participant.** It is uploaded from the native app: picked, cropped to 4:5, resized to ≤1080px and re-encoded as JPEG on the phone.
2. **The server re-checks every upload.**
   - It accepts a raw `image/jpeg` body only (≤3 MB, 320–6000px per side).
   - It parses the JPEG structure and drops every APPn segment except JFIF/Adobe, plus comments. That removes EXIF/GPS, XMP, IPTC and thumbnails.
3. **Encrypted storage inside Postgres for the pilot.** The image is stored AES-256-GCM encrypted (`profile_photos`).
   - **Why not object storage yet:** no public URL can exist; deletion happens in the same transaction as the profile; and there's no extra vendor to configure.
   - **Trigger to move:** when photo volume or DB size makes it costly, move to private S3-compatible object storage (Railway buckets or R2) behind `PhotosService`. That is the only class that touches storage.
4. **Disclosure.**
   - **New `PHOTO` disclosure field:** allowed levels are `AFTER_MUTUAL` and `HIDDEN`. `PREVIEW` is never allowed, and the default is **HIDDEN**: uploading is not sharing.
   - **Consent:** choosing `AFTER_MUTUAL` grants `PROFILE_PHOTO_DISCLOSURE`. Choosing `HIDDEN`, deleting the photo or leaving matchmaking withdraws it.
5. **Access.** `GET /introductions/:id/photo` returns the other person's photo only when all of these hold, re-checked on every request:
   - the introduction is CONFIRMED and the viewer is a party to it;
   - the subject's `PHOTO` level is `AFTER_MUTUAL` and the consent is active;
   - neither has blocked the other, and the subject hasn't withdrawn.

   Every failure is the same 404, so the response reveals nothing. Each view records a `MUTUAL` disclosure event with the field `Photo`. Responses are `Cache-Control: private, no-store`, and the app keeps the image in memory only (`cachePolicy="memory"`). The session token goes in a header, never in the URL.
6. **Never shown to:** matchmakers, facilitators, staff routes, or anyone before both people have said yes.

## Consequences

- **Turning sharing off** stops access immediately, including in introductions that were already accepted.
- **Leaving matchmaking or deleting the account** deletes the photo. The data export shows whether a photo exists, and the member can download it through `GET /participants/me/photo`.
- **Not yet built:**
  - photo upload on the web app;
  - photos in the conversation header;
  - moderation or a liveness check of the photo (identity verification is separate, ADR 0007).
- **Tests:**
  - `test/photos.e2e-spec.ts`: upload validation, metadata stripping, hidden-by-default, before/after approval, revoke, block, outsider, withdrawal.
  - `src/participants/jpeg.spec.ts`.
