# Backup, restore and the deletion replay

Backups: RDS automated backups with point-in-time recovery: at least 7 days, proposed 14, encrypted at rest (`deployment.md`).

## Why a replay is needed

A restore brings the database back to an earlier moment. Anyone who **deleted their account after that moment** would come back to life, which breaks the promise in ADR 0016. The audit log can't help, because it is restored to the same earlier moment.

So every deletion also writes one log line, _after_ the deletion commits. This is the **deletion ledger**:

```json
{
  "context": "DeletionLedger",
  "event": "account.deleted",
  "userId": "<uuid>",
  "source": "member",
  "msg": "Deletion ledger"
}
```

Application logs go to CloudWatch, outside the database, so they survive the restore. Keep the log group's retention **at least as long as backup retention plus 30 days**.

## Restore procedure

1. **Decide the restore point** (time _T_). Keep traffic blocked: maintenance page, or API scaled to 0.
2. Restore RDS to a **new** instance at _T_. Never restore over the live instance.
3. Run `prisma migrate deploy` against it, in case _T_ predates a migration.
4. **Build the replay list:** every `account.deleted` ledger entry from _T − 1 hour_ to now. The hour of overlap is harmless, because the replay is idempotent.

   ```
   fields userId | filter event = "account.deleted" and @timestamp >= "<T-1h>"
   ```

   Export **only the ids** to a file, one per line, on the operator's machine. Delete the file afterwards.

5. **Replay** against the restored database. Workers are not started:

   ```bash
   DATABASE_URL=<restored> ... node dist/cli/replay-deletions.js deletions.txt
   # → {"requested":N,"erased":E,"skipped":S,"failed":0}
   ```

   - `erased`: accounts that came back with the restore and are now deleted again, through the same code path as self-serve deletion. Each is audited as a `SYSTEM` `account.deleted` with `source: restore_replay`.
   - `skipped`: already deleted at _T_, or unknown.
   - If anything is in `failed`, the exit code is non-zero. Fix the cause and re-run; it is safe to repeat.

6. Point the API at the restored instance. Check `/health/ready`, then reopen traffic.
7. Sessions created after _T_ no longer exist, so members simply sign in again. Messages, introductions and responses after _T_ are lost. Decide with the product owner whether to tell affected members, without revealing anyone's participation.

## Quarterly restore drill

- Restore the latest snapshot into an **isolated** account or VPC.
- Run steps 3–5 with a ledger extract.
- Time the whole procedure (that is the RTO) and record the data-loss window (that is the RPO).
- Record the results below. Destroy the drill instance afterwards: it contains real personal data.

| Date                              | Snapshot age | Restore time (RTO) | Data-loss window (RPO) | Replay: requested / erased / failed | Notes |
| --------------------------------- | ------------ | ------------------ | ---------------------- | ----------------------------------- | ----- |
| _first drill before pilot launch_ |              |                    |                        |                                     |       |

**Targets for the pilot (proposed): RTO 4 h, RPO 15 min** (point-in-time recovery).
