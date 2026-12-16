# 0064 — Vouched launch: team-approved recommenders vouch for every single

Status: Accepted (product owner, 2026-12-16)

## Context

The product owner wants to open MyAlárinà before ID verification with Dojah is fully in place,
without opening it to strangers. They asked for accountability: the team approves recommenders,
recommenders approve the people they bring in, so every member traces back to someone the team
trusts and can hold to account. After talking it through they chose:

- anyone may sign up and set up a profile;
- a single is **seen** only once a team-approved recommender has vouched for them, in either of
  two ways: letting them into one of their circles, or recommending them as a friend;
- once vouched, a single may also "Be open" and meet other open singles outside circles;
- ID verification comes later, as a second way in.

The owner was told plainly that an approval is not an identity check: a recommender can be
fooled, and a vouch says nothing about anyone's character (CLAUDE.md §3.4).

## Decision

1. **Recommender approval (`RECOMMENDER_APPROVAL`, on by default).** A person applies in the app
   with a few lines about themselves (encrypted, read only by the team), an optional "who told you
   about us", and a promise to vouch only for people they know personally. Operations admins and
   super admins approve or decline (with a fixed reason code, never shown to the person) in the
   dashboard's Recommenders section. A declined applicant may apply again after
   `RECOMMENDER_REAPPLY_DAYS` (30). The team can **pause** an approved recommender (fixed reason)
   and restore them. Every list, view and decision is audited. Nobody decides on their own account.
2. **Where it applies.** Only an approved recommender may start a circle, put people in one, approve
   a request, add a friend, make a coordinator link, set up a friend's profile, or write a
   recommendation. A paused recommender can do none of these; someone already invited to their
   circle sees only "This circle isn't taking new members right now" (never why). The people they
   already vouched for keep their place.
3. **Recommend a friend.** `POST /recommendations/friend`: mutual friends only. It is accepted the
   same way whatever the friend's situation (it waits until they take part in matchmaking), and
   the friend's page offers "Recommend" for every friend alike, so it never says who is looking.
   The friend accepts or says "Not now" on the Get vouched screen; a decline is never shown.
4. **What counts as a vouch.** An active place in a circle whose owner is approved (or since
   paused), or an accepted recommendation from such a recommender. Guest recommendations and
   recommendations from people never approved don't count. The participant view gains `vouched`.
5. **Vouched launch (`VOUCHED_LAUNCH`, off by default).** Turns on recommender approval and
   `OPEN_NEEDS_VOUCH`, and turns off both ID checks (`REQUIRE_ID_VERIFICATION`,
   `REQUIRE_ID_FOR_MESSAGING`). Production may now run this way, on purpose; it still refuses
   to run with neither (no vouch requirement and no ID check), and refuses both at once.
6. **Accountability, not blame.** The dashboard shows, per recommender, how many people they
   vouched for and counts of reports about and suspensions among those people; per member, who
   vouched for them. Consequences are inside the app (a pause). Terms of Service say a
   recommender vouches, never guarantees.
7. **Existing coordinators** (people who ran a circle, or wrote an accepted recommendation,
   before this change) were approved by the migration with reason `EXISTING_COORDINATOR`.

## Consequences

- Strangers can't meet strangers: in a vouched launch, everyone who can be seen traces back to
  an approved recommender.
- Approving recommenders is a job for the team; it scales by giving it to operations admins.
- When Dojah is ready, turning `VOUCHED_LAUNCH` off brings the ID checks back; a vouch remains a
  separate credibility signal. A later step may verify recommenders first.
- Supersedes ADR 0058's "a verified ID before anyone is seen once deployed" while
  `VOUCHED_LAUNCH` is on.
