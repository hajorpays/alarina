# 0084: Work on profiles, and vouches that say something

- Status: Accepted (owner, 2027-01-02)
- Refines: 0064 (vouched launch), 0082 (setup)

## Context

People are wary of dating apps. Women and men alike want someone serious, with a job or a business,
whom somebody they trust will answer for. We can't promise character (CLAUDE.md §3.4), but we can
make two honest things visible: what someone does, and exactly what a friend says they know.

## Decision

1. **Work is asked on the first page of setup**: a job, a business, self-employed, studying or
   between jobs, with a short line on what it is. It shows on the card and profile and can be
   changed from You. Nobody is shut out for not working, and nobody is ranked or filtered by it.
2. The phone app asks; the server doesn't require it, so older app versions keep working.
3. **A vouch now says what it covers.** The friend ticks "They're single" and "They're ready for
   something serious" (both needed), and, if true, "I know what they do for work" and "I'd introduce
   them to my own family". The same ticks cover recommendations and places in a circle.
4. **Consent first.** The person sees every tick, and who made it, before saying yes, wherever they
   can say yes. Nothing shows to others until then; a no, a withdrawal or leaving deletes the ticks.
   Someone approved straight from their own request gets no ticks, as they haven't read any.
5. Others see "Someone who knows them says…", never who. Ticks are one person's word, and are never
   called a check or a guarantee.
6. Staff see work and ticks on an account. The audit log holds field names only. Both are in the
   member's data export and are deleted with the account.

## Not now

A "Work confirmed" badge, a readiness step, and a "must be working" filter. Each needs its own
decision.
