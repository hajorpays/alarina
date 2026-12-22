# 0073 — A widget that pulls you back in: the dashboard and a blurred picture of who likes you

Status: Accepted (product owner, 2026-12-22: "use an image of an actual person that swiped over
you… make it look modern, crispy and intuitive"; they chose the interactive dashboard).

## Context

The owner wants the home-screen widget to make people open the app, ideally with the photo of the
person who said Interested. ADR 0035 kept the widget to counts only, because a Home or Lock Screen
is seen by others (§6.12). Showing a liker's face there would reveal their interest to whoever
looks at the phone before any match, and would give free members the Likes list that is Plus
(ADR 0065 §2.1).

## Decision

1. **One picture, never recognisable.** The widget may show the newest person waiting on you as a
   strongly blurred picture: `GET /interests/teaser` shrinks their main photo to 16 pixels wide and
   enlarges it again (`blurredTeaser`; Today's Best Fit uses 10), so you can tell it's a real person,
   their colours and shape, but not who (owner, 2026-12-22: "too blurry"; 22 and 30 pixels showed
   enough of a face to be recognised). The sharp photo never leaves the server for this. Plus doesn't sharpen it.
   No name, age or circle appears; the words are "3 people like you · Tap to say hello".
   404 when nobody is waiting; then the card is flat coral with what's new in Discover.
2. **The dashboard.** Small: the picture card full-bleed. Medium: the picture card beside In
   Discover, New in circles and Unread chats. Large (new): greeting, kind-word streak and "Open",
   the picture card, four live tiles (Discover, New, Unread, and a pass countdown or Interested
   left) and two buttons, Open Discover and Today's word (`alarina://word`).
3. **The look.** Flat and crisp like Apple's own widgets: white in light mode, near-black in dark,
   light grey tiles, coral accents; no gradients or glows. The Word widget is flat coral.
4. **Share the word from the widget.** The Word widget's Share button (and a tap on its small
   size) opens `alarina://word?share=1`: the app opens on the word and the share sheet comes up by
   itself, so WhatsApp (chat or Status) is one tap away. iOS doesn't let a widget share by itself.
5. **One widget, your choice.** It changes with the time of day by itself: the word from 5 am to
   noon, the dashboard the rest of the day (Automatic, the default; owner 2026-12-22: "I was
   expecting it to change automatically"). Edit Widget › Show can pin it to Dashboard or Word. The separate
   Word for the day widget stays for anyone who prefers it.
6. **The word over its photo.** The word widgets show the same calm photo as the app's word card
   (by the word's theme, the same one on the same day), with the app's measured dark wash so white
   text stays readable; flat coral only until the app has shared the words. The word carries our
   tag, "MyAlárinà", under it, as the app's word card does (owner, 2026-12-22; this replaces ADR
   0072's "never the app's name" for the word on the Home Screen), and the heart in the corner is
   an outline.
7. Lock Screen widgets stay counts only (no picture), as in ADR 0035.

## Consequences

- Refines ADR 0035's "counts only" for the Home Screen widget: counts plus one blurred picture.
- The app refreshes the picture whenever it opens (at most once a minute), with the counts.
- Covered by `test/plus-likes.e2e-spec.ts` (tiny and blurred for free and Plus, 404 when nobody is waiting).
