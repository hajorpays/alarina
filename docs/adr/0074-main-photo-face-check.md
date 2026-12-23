# 0074: The main photo shows one clear face (our own face check)

- Status: Accepted (owner, 2026-12-23)
- Refines: 0058 (our own photo screening), 0069 (everyone has a photo), 0055 (friend set-ups)

## Context

The owner asked that the photo a person uploads during setup be a photo of *them*. Two things
were weighed:

1. **Is there one clear face?** Detecting faces is reliable and needs no biometric data.
2. **Is it the same person as a live selfie ("Photo verified")?** Comparing faces makes a face
   print, which is biometric data under the NDPA, and it must work fairly for our members.

We tested the open-source comparison model available to run on our own server (face-api's
FaceRecognitionNet, 128-number face prints) on the app's 18 sample photos of Black men and women.
**48 of 208 pairs of different people (23%) scored as the "same person"** under the model's
standard 0.6 cut-off, and two different women scored 0.42, inside the range where real photos of
one person usually fall (0.35–0.5). No threshold lets genuine people through while keeping
strangers out. Shipping it would give a catfish a "Photo verified" chip, which is worse than no
chip. Detection, by contrast, found the one face in all 24 sample portraits, found no face in any
of the 9 scenery photos, and found two faces in 6 of the 7 couple photos.

## Decision

1. **One clear face on the main photo.** Every profile photo goes through our own face check at
   upload (face-api's SSD MobileNet v1, MIT, on TensorFlow.js WebAssembly, in a worker thread; the
   model ships in the package, nothing is sent anywhere). The main photo (position 0) is refused
   when the check finds **no face** (`NO_FACE`), **a group** (`MORE_THAN_ONE_FACE`: another face at
   least half the size of the largest), or **a face too small to recognise** (`FACE_TOO_SMALL`:
   under 8% of the photo's shorter side). Faces the model is less than 60% sure of don't count;
   when none is sure, the photo is tried again turned about 25° each way, so a tilted head passes.
2. **Detection only.** The check returns where faces are and how sure the model is. It never
   computes a face print or compares faces, so no biometric template exists anywhere.
3. **Other photos can be anything** our photo screening allows (ADR 0058). Each photo's answer is
   kept (`profile_photos.face`: true, false, or null when the check couldn't run or the photo is
   older than the check). "Make Main Photo" refuses a photo without a face (an older, unchecked
   photo is checked then); deleting the main photo moves the next photo **with a face** up.
4. **Never blocks on a failure.** If the check can't run or takes longer than 12 seconds, the photo
   goes through (`face` null), like the photo screening. `FACE_CHECK=off` turns it off; tests set a
   detector.
5. **Friendly, specific words.** The app shows the server's message: "Choose a photo where we can
   see your face", "Choose a closer photo…", "Choose a photo of just you. Group photos can go after
   your main one."
6. **Friend set-ups** (ADR 0055) get the same check and, newly, the same sexual-content screening
   as a member's own main photo.
7. **"Photo verified" (selfie match) is held.** It needs a comparison that is fair for our members:
   Dojah's liveness and face match once live keys are in (ADR 0047), or a stronger licensed model,
   tested on a varied set first. When built it gets its own consent (biometric data), an optional
   chip separate from "ID verified", the selfie and face print deleted straight after the check,
   and never an automatic rejection.

## Consequences

- Uploads take about 2 seconds longer (up to about 5 for a photo with no face). The buttons already
  show progress.
- Photos added before this check are not re-checked until one becomes the main photo.
- Detection is not identity: someone can still upload a clear photo of someone else. That is what
  "Photo verified" (decision 7) and the vouched launch (ADR 0064) are for.
