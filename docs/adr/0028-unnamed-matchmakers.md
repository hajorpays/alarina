# 0028 — Matchmakers may stay unnamed to the person they nominate or recommend

- Status: Accepted (product owner, 2026-11-17)
- Refines: 0012 (nomination and invitation design), 0014 (recommendations)

## Context

Some matchmakers want to nominate or recommend a friend without that friend knowing it was
them. Until now the invitation always named the nominator, and the person recommended always
saw the recommender's name (their matches never did).

## Decision

**Nominations.** The nominator is named by default and may tick "Don't tell them it was me"
(`hideMyName`, stored as `nominations.hide_nominator`).

- The invitation email, text and page then say only how they know the person, e.g. "A colleague
  sent you a private invitation. They chose not to share their name." (`ANONYMOUS_SENDER`).
- The invitation API returns `nominatorName: null`.
- The option is offered only for EMAIL and SMS. A WhatsApp invitation is sent from the nominator's
  own number, so the API refuses `hideMyName` with WhatsApp (`ANONYMOUS_NOT_POSSIBLE`) rather than
  promise anonymity it cannot give.

**Recommendations.** The recommender may tick "Don't show my name" (`recommendations.hide_recommender`).

- The person then sees "A friend in your trusted circle" when deciding whether to accept it.
- Their own data export withholds the name as well.
- The form warns that with only one trusted-circle member they may still guess.
- Matches continue never to see recommender names.

**Alárinà still records who acted.** The nominator or recommender id stays on the record and in
the audit log, so rate limits, abuse handling, suspension and provenance (CLAUDE.md §6.10 G) work
unchanged. Anonymity is only towards the recipient.

## Consequences

- Unnamed invitations may be trusted less. Showing the relationship keeps them from reading
  as spam, and the existing contact limits and "don't invite me again" opt-out still apply.
- The personal note can still identify the sender. The form asks them to leave their name out.
- Existing rows default to named, matching earlier behaviour.
