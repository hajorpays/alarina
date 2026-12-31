# Motion

How MyAlárinà moves, on the phone app (`apps/mobile`), the website (`apps/web`) and the admin dashboard (`apps/admin`). Every new screen and every restyle follows this. The owner set these rules on 2026-12-22; they sit alongside the visual rules in [`brand.md`](brand.md).

Motion is there to explain what just happened, never to decorate. It should feel crisp: quick to start, soft to land, never floaty, never bouncy unless the thing is meant to be liquid.

## The numbers

Use the shared tokens, never ad-hoc values:

- **Mobile:** `src/ui/motion.ts`.
- **Admin:** `src/motion/`.
- **Website:** CSS custom properties in `globals.css`.

| Token | Value | Use |
|---|---|---|
| `instant` | 100 ms | press feedback, toggles, colour changes |
| `fast` | 160 ms | small things: chips, pills, icons, a row folding away |
| `base` | 220 ms | most transitions: a card appearing, a field expanding |
| `slow` | 320 ms | big surfaces: sheets, full-screen moves, the theme wipe |
| `morph` | 420 ms, `EASE_MORPH` | one thing turning into another in place: a step opening or folding into its row |
| `sweep` | 900 ms | first-run only: the coral glow crossing the whole screen before sign-up |
| `stagger` | 50 ms | between list rows as they come in, capped at 8 rows |
| exits | 70% of the entrance | leaving is always quicker than arriving |
| ease | `out(cubic)` in, `in(cubic)` out | never linear, except progress and countdowns |

**Doherty threshold:** something visible must change within **100 ms** of a tap, and the whole response must land within **400 ms**. If the work takes longer, show progress straight away: the button becomes the bar, a skeleton or a filling ring. A frozen screen feels broken.

**Frequency of use:** the more often something is used, the less it animates. Use `useFamiliar(key)` on mobile: from the 5th use, motion for that key is shortened, and from the 20th it is nearly instant. First-run moments (a match, a level reached) can be generous; the tenth tap of a tab cannot.

**Reduced motion:** every animation checks the system setting:

- `useReducedMotion()` on mobile;
- `prefers-reduced-motion` on the web;
- `useCalm()` in admin.

With it on, things appear in place. Fades of 120 ms or less are fine; movement, scale and tilt are not.

## The laws

- **Fitts:** big and close beats tiny and far. The main action on a screen is a full-width button within thumb reach (bottom half). Tap targets are at least 44×44 pt; use `hitSlop` for small icons.
- **Hick:** every extra choice slows people down. One prominent action per screen. Group secondary actions behind a menu; show at most 3 options in a row, and pick a sensible default.
- **Stage the focus:** one thing moves at a time, in order of importance. The main element arrives first, then supporting details 50 ms apart. Dim or blur what's behind a sheet or menu so the eye goes where it should.
- **Follow-through:** the container moves first and the details catch up. A card slides in, then its text and buttons settle 40–60 ms later. A pill's leading edge leaves first and the trailing edge catches up.

## The patterns

Each pattern has a shared component; use it rather than rebuilding it.

**Tab pill glide** (`Segmented`; admin `createStretchy`)
- When the selection moves, the edge facing the new tab moves first (`fast`) and the far edge catches up (`base`).
- The pill stretches towards its target, then settles. No spring, no overshoot.

**Button → progress** (`Button busy`)
- A busy button doesn't swap to a spinner. The button itself becomes the bar: a fill sweeps across it while the work runs.
- When the work finishes, the fill completes and the button returns.

**Pulse to confirm** (`Pulse`, success toasts)
- Success is felt, not just said: a quick scale pulse (1 → 1.06 → 1, `fast`), a check that draws in, and a success haptic.
- Never a silent "Saved".

**Hold to confirm** (`HoldButton`)
- For deletes and anything you can't undo. Press and hold; the button fills up like water in a tank, with a gently moving surface, over about 1.2 s.
- Let go early and it drains back. Nothing happens.
- When full, the action runs, with a success haptic and pulse.
- It replaces the "Are you sure?" dialog for single, clearly labelled destructive actions.

**Delete collapse** (lists)
- The row fades and folds its height away (`fast`). The rows below close the gap with a layout transition (`base`).
- Never a jump.

**Toast stack** (`ToastHost`)
- New toasts land on top. Older ones compress into a pile behind (scaled down, offset a few points, dimmed).
- Tapping the pile fans them out into a list; tapping again folds them back.
- Each toast leaves faster than it came.

**Origin-aware menu** (`ActionMenu`, chat menu)
- A menu grows out of the button or point that opened it (transform origin = that point), and shrinks back into it.
- Never from the centre of the screen.

**Search expand** (`SearchExpand`)
- Search starts as a bare magnifier icon. Tapping it expands the field from the icon's position (`base`) and focuses it.
- Clearing and blurring it collapses it back.

**Avatar fan-out** (`AvatarStack`)
- Overlapping faces spread apart when you hover (web) or press (phone), and close again when you leave.
- Follow-through: the first face moves first, the rest 30 ms apart.

**Velocity tilt** (`RangeSlider`)
- While dragging a slider, the floating number tilts with drag speed (up to ±12°) and straightens when you slow down or let go.

**Liquid heart** (Interested)
- The heart behaves like liquid in glass: on tap it swells, sloshes side to side two or three times with a decaying tilt, then settles.
- This is the one place a wobble is allowed.

**Rubber band** (custom drags)
- Dragging past an edge keeps moving with resistance (about 0.2–0.35 of the finger's travel) and eases back on release.
- Lists use the system's own bounce; anything we drag ourselves (toasts, sheets, the swipe deck) must do the same.

**Reveal with masks**
- Images and big headings are revealed by a moving mask (clip or a sliding cover), not by fading from nothing.
- Use it for first-time reveals (a match, a level, a love type), not for everyday screens.

**Dark mode wipe** (admin theme switch; any future in-app switch)
- The new theme spreads out from the point you tapped, like ink, as a growing circle (about 560 ms, even-paced, so the spread is seen).
- The system following the OS setting doesn't animate.

**Stagger list rows**
- Rows come in 50 ms apart (`stagger(i)`), capped at 8 so long lists don't drag.
- Only on first load, never on every refresh.

**Subtle tabs** (owner, 2026-12-18)
- Segmented controls, tab pills and tab bars glide in about 180 ms with ease-out.
- No springs, bounce, overshoot or scaling on tabs.

## Checklist for any new UI

1. Does something respond within 100 ms of every tap?
2. Is anything slower than 400 ms showing progress?
3. Are exits shorter than entrances?
4. Do lists stagger at 50 ms and only on first load?
5. Is the main action big and near the thumb?
6. Is there only one prominent choice?
7. Does it all switch off with reduced motion?
8. Does a frequently used control animate less over time?
