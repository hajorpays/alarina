# ADR 0030 — Guest matchmakers and matchmaker mode

- Status: Accepted
- Date: 2026-11-17

## Context

Many natural matchmakers are married, engaged or partnered. They want to help a friend meet
someone. They don't want an account, a profile, or anything that looks like they are on a
dating app. Before this change, an account was needed to nominate anyone.

## Decision

### 1. Guest nominations (no account)

- The public page `/help-a-friend` takes the guest's first name and email, plus the friend's
  first name, email, relationship, an optional acquaintance length, an optional note and
  "Don't tell them it was me" (ADR 0028).
- The guest confirms **their own email** with a one-time code (OTP purpose `GUEST_ACTION`).
  They also confirm they are 18 or older and agree to the Terms and Privacy Notice. This is
  recorded as consent `GUEST_MATCHMAKER`, source `GUEST_NOMINATION`.
  - Why the code is required: it stops people sending invitations under someone else's name.
    It also makes the nominator accountable, the same as an account holder.
- Behind the scenes a guest is a minimal `users` row:
  - Fields: email (hash + encrypted), first name, age confirmation, `guest_at`, MATCHMAKER role.
  - It has no sessions, no password, no Google link and no account-registration consent.
  - Because the nomination runs through the normal `NominationsService`, the same rules apply:
    per-nominator limits, global opt-outs, duplicate checks, anonymity and pause switches.
- Email invitations only (SMS is off — ADR 0024).
- A **private link** (`/g/<token>`, random 256-bit token, only its SHA-256 hash is stored on the
  nomination) is shown on screen and emailed to the guest.
  - The email does not name the friend.
  - The page shows what any nominator sees: sent / responded / joined (if shared) / expired /
    withdrawn. It never shows the answer itself.
  - The guest can withdraw an open invitation from it. Resending is not offered.
  - The page is `noindex` and `no-referrer`.
- **Upgrade:** if the guest later creates an account with the same email, it is treated as a
  new account: `isNewAccount` is true and they agree to the account terms themselves. Their
  nominations carry over, and `guest_at` is cleared when registration consent is granted.
- **Retention:** a guest record is deleted by the maintenance job once it has no nominations
  and no pending or accepted recommendations left, and `guest_at` is more than 30 days old.
  Nominations follow the invitation retention schedule. Trust links the guest accepted are
  removed with the record (they only say who accepted them).

### 2. Guest recommendations (no account)

- A participant's **recommender** trusted-circle link (`/t/<token>`) can be used without an
  account. Someone not signed in sees "{name} trusts you" and a recommendation form: their first
  name, email, relationship, an optional acquaintance length and note, and "Don't show my name".
- They confirm their email with a code and agree to the terms, as for guest nominations
  (consent `GUEST_MATCHMAKER`, source `GUEST_RECOMMENDATION`).
- The link is accepted as that guest (the normal trusted-circle grant), and the recommendation
  goes through the normal `RecommendationsService`. The participant still accepts or declines
  it, and the author never learns which.
- A private link (`/g/r/<token>`, SHA-256 stored on the recommendation) shows "waiting" or
  "they have looked at it" and lets the author withdraw it, which deletes the note.
- Tokens for these endpoints travel in request bodies, not URLs.
- Links with the MATCHMAKER or TRUSTED_MATCHMAKER permission still need an account, because
  suggesting introductions happens inside the app. Suggesting two friends and referrals also
  need an account.

### 3. Matchmaker mode (account holders not in matchmaking)

When a signed-in person's participant status is `NOT_STARTED` or `WITHDRAWN`:

- Web: navigation hides Matches and Chats, and "You" opens account settings.
- Mobile: the Introductions and Messages tabs are hidden, and the Introductions tile on Home
  becomes "Your account".
- The home hero becomes "Help someone meet their person" with Nominate and Suggest-two actions,
  plus a "Refer a friend" shortcut.
- A quiet "Looking for someone yourself? Join matchmaking" link stays available.

Nothing about matchmaking is shown to them unless they choose to join.

## Consequences

- One code-confirmed step replaces account creation for the most common matchmaker action.
- Guest records are personal data. They appear in the data inventory with their retention.
- Guest pages are web pages, reached from emailed or shared links, so the app needs no guest flow.
