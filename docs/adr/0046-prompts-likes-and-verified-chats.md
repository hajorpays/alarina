# 0046. Prompts, likes with a comment, and a verified ID before chatting

Date: 2026-12-05 · Status: Accepted

## Context

The product owner reviewed Alárinà against the top-earning dating apps and picked three changes:

- A verified ID should be required, at least before messaging, so the app can honestly say
  "everyone you chat with is verified".
- Profiles should have short prompts to answer, such as "My ideal Sunday looks like".
- A like should be able to point at one photo or one answer, with a comment, so it starts a
  conversation.

ADR 0031 made ID verification optional for now (`REQUIRE_ID_VERIFICATION=false`).

## Decision

**A verified ID before sending in a match chat.**

- `REQUIRE_ID_FOR_MESSAGING` (default `true`) controls this.
- Anyone without a current VERIFIED record can still read a dating chat (`MATCH`), but can't send
  in it. The API refuses with 403 `VERIFICATION_REQUIRED`, and the conversation view reports
  `needsVerification`.
- The app shows "Verify your ID to chat" in place of the composer, and links to the new ID check
  screen. That screen covers consent, then the provider's hosted page, so Alárinà never sees the
  NIN or the selfie.
- Friend chats and matchmaker check-ins are exempt, because those people already know each other.
- Browsing, Interested and matching are unchanged. `REQUIRE_ID_VERIFICATION` still decides
  whether verification is needed to enter the pool.
- Cards show an "ID verified" chip. It is a separate indicator, never a promise about character
  (CLAUDE.md §3.4, §6.6).

**Prompts.**

- A member answers up to three prompts from a fixed list (`PROFILE_PROMPTS`). Answers are at most
  150 characters.
- They're stored in `profile_prompts`, and set with `GET` and `PUT /participants/me/prompts`.
- Prompts appear on the person's card, which only people who can already see them can open. They
  add nothing to who can see whom.
- Prompts are free text the member writes about themselves. Nothing is inferred from them, and
  they play no part in matching.

**Likes on something specific.**

- `POST /discover/:userId` with `INTERESTED` can carry:
  - `liked`: `photo:<position>` or `prompt:<key>`;
  - `comment`: optional, at most 140 characters.
- The target must still be on their profile. A comment needs a target.
- The comment is encrypted, and only the person it was sent to sees it, in their Interested list
  (`liked`, `comment`). A like on a prompt shows the person their own answer back.
- A plain Interested works as before. All rules are unchanged: daily cap, eligibility, and a
  "Not now" is never shown.

## Consequences

- **Schema:**
  - a new `profile_prompts` table;
  - `liked_target` and `comment_encrypted` on `interests`, which go when the interest goes.
- **Retention:** deleting an account deletes the person's prompts (cascade).
- **The pilot:** members can't message a match until a real provider is set up (Smile ID, ADR
  0008). In development, the mock provider has a "mark as verified" button on the ID check
  screen.
