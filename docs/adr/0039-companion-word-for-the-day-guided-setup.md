# ADR 0039 — Companion, word for the day, and goal-first guided setup

**Status:** Accepted · **Date:** 2026-12-04

## Decision

**The companion.**
- Every member has a companion with a Nigerian name of the opposite gender:
  - **Obi** ("heart", Igbo) for women;
  - **Phebe** ("bright one", Romans 16:1–2) for men, and for anyone whose gender isn't known,
    including matchmakers, who aren't asked. Renamed from Ife on 2026-12-05 at the product
    owner's request; the character and her gele are unchanged.
- It is a furry coral speech-bubble character: Obi in a fila, Phebe in a gele (`apps/mobile/src/ui/mascot.tsx`). Since 2026-12-31 (owner) it is modelled and rendered in 3D with Blender from our own script (`docs/mascot/`), replacing the flat drawing; it is not AI-generated. Alárinà means "go-between". No emoji people.

**The word for the day.**
- Original lines, cited like verses ("Alárinà 3:4"), are in `packages/shared/src/companion.ts`. Every line has its own chapter and its own verse number (a test keeps them unique); each belongs to one of seven themes and is tagged for everyone, women or men. The lines encouraging women to make the first move are tagged for women.
- When the app opens, no more than every 4 hours, `GET /companion` returns a random word, one nudge, and a status line. It is not shown during setup or link flows.

**Sharing.**
- Only the word card is captured as an image and shared.
- The nudge can name a friend, so it is never part of the shared image.

**Nudges.**
- A nudge never names or describes a member.
- It gives counts of people the viewer could see anyway: every hard rule, genotype included, is applied first. The only name it uses is a friend who coordinates a circle the viewer can already see.
- For example: "Two new men joined Toyosi's circle this week. Ask Toyosi for a pass. Don't be shy."
- In order:
  1. people waiting on an "Interested";
  2. new people in a friend's circle;
  3. new people in your own browsable circle;
  4. add a friend or find a circle.

**The status line** ("how you're doing") uses only the member's own activity: matches, "Interested" sent this week, friends and circles.

**Guided setup (`/journey`).**
- New members get the goal first: find someone, help friends (matchmaker only, a short path), or both.
- After that it is one question per screen with a progress bar, and the companion speaks on each screen, using the member's name and earlier answers.
- The promise screen explains privacy and collects the two participation consents, separately.
- Genotype has its own consent and disclaimer, and can be skipped.
- Faith is still never prompted (ADR 0004).
- Answers save as the member goes, so coming back resumes at the first unanswered question.
- The existing step editors remain for changes from You.
- Look (owner, 2026-12-31): the same scene as the questions before sign-up (ADR 0082): type and a
  sheet, no pictures. Obi and Phebe don't appear in setup, and the step introducing them is gone;
  they stay in the rest of the app. Tapping the progress shows every answer so far, and any can be
  changed. The button, and the consent ticks beside it, stay at the bottom of the sheet. Questions,
  saving, consents and resuming are unchanged. What someone said they're looking for before sign-up
  comes picked, to confirm.
- **Four short pages** (owner, 2027-01-01; `apps/mobile/src/features/setup-quick.tsx`), replacing the
  one-question-per-screen list above, which felt like a second questionnaire after the questions
  before sign-up: you (first name, gender, birthday); the promise (community standards and the two
  participation consents, three separate ticks, none pre-ticked); who you'd like to meet (their goal from
  before sign-up shown as a line they can change, state and city, an age range suggested from your age); and your life (children,
  smoking, drinking, and genotype, still optional with its own consent). Matchmakers get one page:
  first name, and status if they haven't said. Who you're here for is asked only if it wasn't answered before sign-up.
  The server's minimum is unchanged. Interests, a line about you, when you'd like to marry and more
  photos wait in You. Setup no longer asks how you'd like to meet people: it ends by pointing to a
  friend's circle, or to Discover for someone already vouched for, and "Be open" stays its own
  choice there. Each page saves when you continue, and coming back opens the first unfinished one.
  The older styles stay behind one setting in `journey.tsx`.
