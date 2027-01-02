# 0079: One account per inbox

- Status: Accepted (owner, 2026-12-29)
- Refines: 0023 (email-first sign-in), 0051 (no passwords), 0050 (per-address code limit)

## Context

Addresses were stored exactly as typed, lower-cased. Gmail ignores everything after a "+" and
every dot, so `tolu+2@gmail.com`, `t.olu@gmail.com` and `tolu@gmail.com` reach one inbox but
made three accounts. One person could open as many accounts as they liked, get round the daily
code limit, and come back after a block or a suspension with a "new" address.

## Decision

1. `normalizeEmail` (shared) gives one address per inbox. It trims and lower-cases, drops the
   "+tag" at providers known to deliver aliases to the same inbox (Gmail, Outlook/Hotmail/Live,
   iCloud, Proton, Fastmail, Zoho), and drops Gmail's dots, treating googlemail.com as gmail.com.
   Other domains keep their "+", because there it can be a different mailbox.
2. Everything that stores, looks up or limits an address goes through it: email codes, Google
   and Apple sign-in, invitations, guest matchmakers, support sign-out, admin lookups, the staff
   and App Store review scripts. Codes go to the inbox's one address, so an alias signs in to the
   account that already owns that inbox.
3. Accounts made before this are rewritten by `pnpm --filter api canonical-emails` (counts only,
   safe to run again). When two accounts already share an inbox, both are left exactly as they are
   and counted as `shared`. A person decides; nothing is merged automatically.
4. A staff account needs its own inbox. A "+admin" alias of a member's Gmail no longer works for
   it, because that alias now signs in to the member account (staff-only accounts, 0040).
5. (Owner, 2027-01-02) An address someone types can't carry a "+" at all, at any provider: sign-in,
   invitations and guest forms refuse it and say to use the address without it. Only letters,
   numbers, dot, dash and underscore are accepted, with no dot at either end or two in a row.
   Rare but legal characters (an apostrophe, say) are refused too. Addresses Google or Apple vouch
   for may still carry a "+", and stored ones are untouched, so a "+" account at another domain
   can only come in through Google or Apple.

## Consequences

- A Gmail address shows without its dots in the person's own account details.
- Custom domains (and catch-all inboxes) can still make many addresses. That needs a person or a
  domain, and the vouched launch (0064) already stands between any new account and being seen.
