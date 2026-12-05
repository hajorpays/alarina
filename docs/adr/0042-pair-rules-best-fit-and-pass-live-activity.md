# 0042. Pair rules for matchmakers, "best fit" on a pass, and the pass Live Activity

Date: 2026-12-04 · Status: Accepted

## Context

Match two friends let a coordinator pair two people who could never be put forward to each other
(two men each looking for a woman, or two possible genotype carriers, ADR 0038); the pair then
waited quietly forever. A new pass opened straight onto a deck, which is a lot of choice at once.
The iPhone Dynamic Island was unused.

## Decision

1. **Pair rules.** When both people are already on the app (circle members or trust grants),
   creating a pair checks who each is looking for, genotype, blocks and, once both have finished
   setup, every other hard constraint. A failing pair is refused with `NOT_A_FIT` ("These two
   can't be matched"), never a reason. After the first pick, the list hides friends who can't be
   paired with them (`GET /introduction-proposals/people/misfits`), with one line: "Showing friends
   who could be a match for X". Nominees are never checked or hidden, since that would show
   whether they joined; they keep the existing quiet wait, and activation re-checks everything.
   Because several rules are folded together, a hidden friend never reveals which rule applied.
2. **Best fit.** `GET /discover/best?circle=` returns the single best fit among the people the
   viewer could already see in that circle (same filter as Discover), ranked by the rules-based
   score, with up to three plain reasons filtered by the subject's disclosure settings (values
   never). No score is returned. When a new pass arrives, Discover first asks "Want a suggestion
   first?" (once per pass, on the device); yes reveals the best fit, no carries on to the deck.
   "Who fits me best" in Discover's header asks again at any time.
3. **Pass Live Activity (iOS).** In a pass's final 8 hours (the iOS limit), the Dynamic Island and
   lock screen show a ticket mark, a self-updating countdown and "N to see". Never a name, photo or
   circle name. Tapping opens Discover on that circle. It ends when the pass ends or on sign-out,
   and the system Live Activities switch turns it off. Native code lives in
   `apps/mobile/modules/alarina-live-activity` and `targets/widget/pass-activity.swift`; it needs a
   development or store build (not Expo Go).

## Consequences

- A coordinator learns only that two of their friends aren't a fit, never why.
- The best fit is a suggestion among people already visible; it reveals nothing new.
- The Live Activity's Swift must be compiled in an EAS/macOS build; it cannot be checked on Windows.

## Addendum (2026-12-04): asking a circle directly, and removal reasons

- **Ask a recommender** no longer uses links. You pick who needs a match, then a circle from
  `GET /network-referrals/circles`: circles run by your friends (PUBLIC or FRIENDS) or by members
  of your circle (PUBLIC, or FRIENDS if also friends), open, never PRIVATE and never blocked. The
  referral goes straight to that coordinator (`circleId` on create/forward) as EXPLORING, with a
  HELP_REQUESTED nudge. Asking the same coordinator about the same person twice is refused. The
  older single-use link still works for links already sent.
- **Removing a member** needs a reason (`REMOVE_REASONS`), chosen in the same sheet that asks
  "Remove X?". No approval from the person. The reason is kept in the audit record only; they are
  never told it.
