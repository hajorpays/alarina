# ADR 0016 — Messaging, safety review and privacy rights

**Status:** Accepted (retention periods and the tombstone period are proposed and need confirmation by counsel) · **Date:** 2026-11-10

## Context

Phase 6 delivers CLAUDE.md §6.11 (messaging), §5.4 and §6.13 (safety administration with least privilege) and §11 (NDPA 2023 rights). It builds on ADR 0010, which set the conversation lifecycle, text-only messaging and the 12-month retention of reported content. This ADR records how those rules were implemented and the decisions ADR 0010 left open.

## Decisions

### Conversations

- **One conversation per confirmed introduction.** It is created in the same transaction that confirms the introduction, with exactly two members. Access is **by membership only**: no matchmaker, facilitator, Trusted Circle or admin route reads `messages`. Everyone else gets a 404, so nobody can tell whether a conversation exists.
- **Separate MESSAGING consent.** Each person agrees to "how messaging works" the first time they open a conversation (CLAUDE.md §6.3: not bundled with introductions). They can read before agreeing, but cannot send until they agree. They can withdraw this from privacy settings, which stops sending.
- **Text only, sanitised.** Messages are limited to 2,000 characters. Control characters and bidirectional or invisible characters (which can disguise text) are removed, line endings are normalised, and runs of blank lines are limited. Message bodies are stored AES-256-GCM encrypted. **No end-to-end encryption is claimed**, and the UI says so.
- **States** (as seen by both people, never revealing who acted):

  | Cause                                  | State         | What both people see                        |
  | -------------------------------------- | ------------- | ------------------------------------------- |
  | Block, or safety action against either | `UNAVAILABLE` | No name, no messages, "no longer available" |
  | Step back, "end all", account deletion | `ENDED`       | History readable until purged; can't send   |
  | Withdrawing from matchmaking           | stays `OPEN`  | — (ADR 0010: confirmed introductions stay)  |

- **Limits:** 300 messages per person per conversation per day, plus a throttle of 20 sends per minute.
- **Not audited, on purpose.** An append-only record of who messaged whom, and when, would itself be sensitive relationship data. Lifecycle events (introduction confirmed or closed) are already audited.
- **Delivery:** superseded by ADR 0017 (WebSocket signals, presence and typing). Polling remains only as a fallback. Push and SMS "new message" notifications come with the notification work, using discreet wording (CLAUDE.md §6.12).

### Reports

- Anyone who has been shown an introduction can report the other person, with an optional block (on by default in the UI).
- The reported person is never told. A report never restricts anyone automatically; a reviewer decides.
- **Evidence is copied at report time.** The most recent 100 messages of the conversation are copied, encrypted, onto the report, so the reviewer sees what the reporter saw, even after the conversation's own messages are purged. The reporter is told this before sending.
- The reporter sees only `RECEIVED` or `REVIEWED`, never the outcome for the other person.
- Limit: 5 reports per person per day. The limit message points to 112 for emergencies.

### Safety console (SAFETY_REVIEWER, SUPER_ADMIN)

- **The queue is pseudonymous.** It shows the category, dates, counts and a `subjectRef`: the first 12 hex characters of SHA-256 of `subject:<userId>`. That is stable enough to group reports, but it is not a name, phone number or ID.
- **Opening a case requires a coded purpose** (INVESTIGATE_REPORT, USER_SAFETY_EMERGENCY or LEGAL_REQUEST). The open is audited with that purpose. The only message content a reviewer can ever see is the evidence attached to a report. **There is no admin route to a live conversation.**
- **Nobody reviews a case they are part of** (`SELF_REVIEW`).
- Decisions are **reason-coded**. Free-text notes are encrypted and kept out of audit metadata. Each decision is recorded as a `safety_incident`:
  - `NO_ACTION`.
  - `MATCHING_RESTRICTED`: sets `users.matchingRestrictedAt`, which excludes the person from matching readiness, and closes their pending introductions. Existing conversations continue, because both people consented to them.
  - `SUSPENDED`: sets the account status to SUSPENDED, revokes every session, closes every open introduction, makes their conversations `UNAVAILABLE` and revokes referrals about them.
  - `REINSTATED`: lifts a restriction or suspension, addressed by `subjectRef`. Anything already closed stays closed.
- **Legal hold** (SUPER_ADMIN only) keeps a report's content past its retention date. It also blocks the final purge of either party's account tombstone.

### Privacy rights (NDPA 2023)

| Right            | How                                                                                                                                                                                                                                                                                                                          |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Access           | Self-serve JSON download, recorded as a completed ACCESS request and audited. It includes the person's own messages and those sent to them (except in `UNAVAILABLE` conversations, where only their own), safety decisions about them, and reports they made. **It excludes reports made about them**, to protect reporters. |
| Correction       | Request to the support queue (SUPPORT_AGENT, SUPER_ADMIN). Agents see the request, name and masked phone only, and cannot handle their own request.                                                                                                                                                                          |
| Objection        | Same queue.                                                                                                                                                                                                                                                                                                                  |
| Withdraw consent | MESSAGING and MARKETING_COMMUNICATIONS here. Matchmaking consents are managed through the existing participation and withdrawal flow.                                                                                                                                                                                        |
| Deletion         | **Self-serve and immediate.** It requires typing `DELETE MY ACCOUNT` and a sign-in within the last 30 minutes.                                                                                                                                                                                                               |

**What account deletion does:**

1. Leaves matchmaking through the normal withdrawal path.
2. Closes the person's introductions and their conversations (`ACCOUNT_DELETED`, which the counterpart sees as `ENDED`).
3. Deletes the messages the person sent.
4. Revokes their referrals.
5. Deletes their nominations and any suggestions waiting on those nominees, their Trusted Circle grants, recommendations, verification records, blocks, profile, roles and sessions.
6. Withdraws every consent.

The `users` row becomes a **tombstone**:

- status `DELETED`, `deletedAt` set;
- name removed;
- phone replaced by a random `deleted:` hash.

The same number can therefore register again as a new account. The tombstone holds the consent ledger and links any safety reports. It is hard-deleted after **365 days**, unless a report involving the person is on legal hold.

### Retention jobs (daily maintenance)

| Data                                | Rule                                                                 |
| ----------------------------------- | -------------------------------------------------------------------- |
| Messages in a closed conversation   | Deleted 90 days after closing                                        |
| Report details and evidence         | Cleared at `retain_until` (created + 365 days) unless on legal hold  |
| Privacy-request details and replies | Cleared 90 days after completion (the request row stays as evidence) |
| Deleted-account tombstones          | Hard-deleted after 365 days unless a related report is on legal hold |

All periods are configurable (`SAFETY_*` environment variables) and **proposed, pending counsel**.

## Consequences

- Admins cannot browse conversations. Any content access goes through a report, a purpose and the audit log.
- Hard-deleting a tombstone cascades through the remaining rows. Audit logs keep only the opaque ID.
- Deferred:
  - image messages (ADR 0010);
  - push and SMS message notifications;
  - automated abuse detection beyond rate limits;
  - an appeals workflow (reinstatement exists; a member-facing appeal form does not);
  - a breach-response runbook (Phase 7).
