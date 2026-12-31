# MyAlárinà brand and UI

**Name.** _MyAlárinà_ is Yoruba for "go-between": the friend who introduces two people.

**Mark.** Two figures lean in to form an "A". A marigold point above them is the friend who introduced them, and an arc joins the two. The source geometry is `MARK` in `apps/web/src/components/brand.tsx`.

## Logo (2026-11-29, ADR 0031)

Two rounded strokes lean in to make a heart: one solid, one translucent (63%). They stand for two people meeting through a friend, and the shape also reads as a quiet check mark, a "yes". The mark is white on a coral squircle with a gradient from #FF5C5C to #E83048, or solid coral #F2454B on light backgrounds. The wordmark "MyAlárinà" is set in the system font (SF Pro Display) at weight 800 with tight tracking (-3.5%). No serif.

Sources: `apps/mobile/assets/images/{icon,splash-icon,brand-mark,android-icon-*,notification-icon,favicon}.png` (rendered at 4× supersampling) and `apps/web/src/components/brand.tsx` (`MARK`) plus `public/brand/*.svg`. Keep them in sync. The older indigo "A" mark is retired.

## Assets

| Asset                                | Where                                                                                                                   |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Favicon (SVG)                        | `apps/web/src/app/icon.svg`                                                                                             |
| iOS home-screen icon (180 px PNG)    | `apps/web/src/app/apple-icon.tsx`, generated at build                                                                   |
| PWA icons: 192, 512 and maskable 512 | `apps/web/src/app/pwa/[file]/route.tsx`, served at `/pwa/*.png`                                                         |
| Link preview image (1200×630)        | `apps/web/src/app/opengraph-image.tsx`                                                                                  |
| Logo files                           | `apps/web/public/brand/`: `alarina-mark.svg`, `alarina-app-icon.svg`, `alarina-logo-light.svg`, `alarina-logo-dark.svg` |

The logo SVG files set the wordmark as live text in Instrument Serif. Outline the text before sending the files to print.

## Palette ("Lagos evening")

| Colour       | Hex       | Used for                          |
| ------------ | --------- | --------------------------------- |
| Ink          | `#16121c` | Text                              |
| Ivory        | `#fbf8f4` | App background                    |
| Coral        | `#c2412d` | Primary actions                   |
| Adire indigo | `#262a62` | Hero panels and the app-icon tile |
| Marigold     | `#e8a33d` | Accent and the "friend" dot       |
| Peach        | `#f8dccd` | Soft surfaces                     |
| Sage         | `#3f6b57` | Success and online                |

The tokens live in `apps/web/src/app/globals.css`. Don't use hearts, roses or pink romance gradients (CLAUDE.md §12).

## Type

- **SF Pro on Apple devices, Plus Jakarta Sans elsewhere.** The stack is `-apple-system, BlinkMacSystemFont, Plus Jakarta Sans, …`.
  - iPhones, iPads and Macs render Apple's system font, as the Human Interface Guidelines expect. Its Text and Display optical sizes switch automatically.
  - SF Pro's licence doesn't allow self-hosting it, so Android, Windows and Linux use Jakarta (`next/font`, self-hosted, weights 400–800).
  - Never put generic `system-ui` before Jakarta: on Windows and Android it isn't SF.
- **Apple HIG text styles** are Tailwind tokens, in rem so the reader's browser text size is respected (the web's version of Dynamic Type):

  | Class                | Size / line | Used for                         |
  | -------------------- | ----------- | -------------------------------- |
  | `text-large-title`   | 34 / 41     | Page titles                      |
  | `text-title1` … `3`  | 28, 22, 20  | Section and card titles          |
  | `text-headline`      | 17 / 22     | Buttons, emphasised rows (600)   |
  | `text-body`          | 17 / 22     | Body text (the `body` default)   |
  | `text-callout`       | 16 / 21     | Secondary paragraphs             |
  | `text-subheadline`   | 15 / 20     | Form labels, list secondary text |
  | `text-footnote`      | 13 / 18     | Hints, eyebrows, section headers |
  | `text-caption` / `2` | 12, 11      | Chips, tab bar labels            |

  Use these rather than `text-[Npx]`, `text-sm` or `text-xs`. The landing hero keeps two larger display sizes, also in rem.

- Headlines (`font-display`): 700, tracking −0.028em.
- The `vietnamese` subset is loaded because it carries the dot-below and tone letters Yoruba needs (Ẹ, ọ, ṣ, à).

## Apple HIG rules applied

- **Touch targets:** at least 44×44pt for every tappable control. Large buttons are 50pt high with a 17pt semibold label.
- **Press feedback:** buttons dim and shrink slightly when pressed. Nothing lifts on hover.
- **Text fields:** 50pt high with 17pt text. Below 16px, iOS Safari zooms the page on focus.
- **Grouped lists:** choices such as "How should it reach them?" are an inset grouped list. Each row has a title and subtitle, hairline separators sit between rows, and a trailing checkmark marks the selected row instead of a radio dot.
- **Materials:** the glass utilities below stand in for iOS materials.
- **Motion:** honours `prefers-reduced-motion`.
- The logo SVGs in `public/brand/` still set the wordmark in Instrument Serif. Refresh them if the wordmark should match.

## Glass (Apple-style)

- **Utilities** in `globals.css`:
  - `glass`: cards, list groups and secondary buttons;
  - `glass-strong`: the tab bar, sign-in sheet and floating chips;
  - `glass-dark`: chips and captions over photos or indigo panels (always snow text).
- **Construction:** a translucent fill, `backdrop-filter: blur() saturate()`, a bright hairline edge and an inner top highlight.
- **The backdrop:** a fixed `.app-backdrop` gives glass something to refract: soft indigo, marigold and sage light on ivory, deeper in dark mode.
- **Fallback:** browsers without `backdrop-filter` get solid surfaces.

## Photography (real stock photos)

Decision (2026-11-16): the earlier AI-generated images and emoji "avatars" were rejected by the product owner as fake-looking. We now use real photographs by real photographers from Unsplash. No AI imagery.

- **Location:** `apps/web/public/images/photos/` (1600px) and `apps/mobile/assets/images/photos/` (900px). On web they render through `StockPhoto` (`components/stock.tsx`).
- **Where they appear:** marketing, sign-in, onboarding and empty states only.
- **Labelling:** a small note says "Photos of models via Unsplash, not members."
- **Never on introduction or chat cards.** Members' own photos (ADR 0027) are the only faces in the product, and only after mutual approval.

| File | Unsplash image |
| ---- | -------------- |
| `couple-denim.jpg` | https://images.unsplash.com/photo-1626701227705-ccce31109e9a |
| `couple-hug.jpg` | https://images.unsplash.com/photo-1655683576616-c40706fa79f2 |
| `couple-red-dress.jpg` | https://images.unsplash.com/photo-1611620005152-bb5732ceff8d |
| `couple-seated.jpg` | https://images.unsplash.com/photo-1611619669093-ea9860cf027f |
| `couple-studio.jpg` | https://images.unsplash.com/photo-1622730876544-7bdb6496747c |
| `couple-teal.jpg` | https://images.unsplash.com/photo-1554445163-2e5f0d18a7c7 |
| `friends-green.jpg` | https://images.unsplash.com/photo-1547187028-d29fa38aeb91 |
| `man-cap.jpg` | https://images.unsplash.com/photo-1621624666561-84d0107001dc |
| `man-glasses.jpg` | https://images.unsplash.com/photo-1614023342667-6f060e9d1e04 |
| `man-portrait.jpg` | https://images.unsplash.com/photo-1612213993024-b0ed04dfb248 |
| `man-smile.jpg` | https://images.unsplash.com/photo-1522529599102-193c0d76b5b6 |
| `woman-braids.jpg` | https://images.unsplash.com/photo-1618298363483-e31a31f1a1e2 |
| `woman-locs.jpg` | https://images.unsplash.com/photo-1645736353780-e70a7d508088 |
| `woman-portrait.jpg` | https://images.unsplash.com/photo-1561406636-b80293969660 |
| `woman-smile.jpg` | https://images.unsplash.com/photo-1508002366005-75a695ee2d17 |

### Circle demo people (ADR 0031)

Used for the welcome photo wall (`apps/mobile/assets/images/people/`) and the fictional demo circle members in the seed (`apps/api/prisma/seed-photos/`). They are models, never real members.

| File | Unsplash photo | Photographer |
| --- | --- | --- |
| w-amara | 1508002366005-75a695ee2d17 | @isaiahmcclean |
| w-ifeoma | 1573497019189-90a00bb1f26f | @wocintechchat |
| w-tolu | 1614174756993-80e8a9ca854b | @thatbaptista_ |
| w-kemi | 1618298363483-e31a31f1a1e2 | @troymade |
| w-adaeze | 1620424037570-15137a4a562d | @expressee |
| w-zainab | 1656473031949-5541282f05a4 | @jabarib |
| w-bisi | 1656473031961-9d5d9ee19f40 | @jabarib |
| w-nneka | 1662850886700-4ec19bd30d11 | @nolanrmanning |
| m-tunde | 1565148343401-5e4aa8f9c2cf | @whatuprell |
| m-emeka | 1596529257881-85dfcdc8f880 | @iamdivineeffiong |
| m-dayo | 1612213993024-b0ed04dfb248 | @kingsleyoseiabrah |
| m-segun | 1625181796571-7f0d4571ab12 | @iamdivineeffiong |
| m-chidi | 1659658380204-65b7a2638779 | @callys_corner |
| m-femi | 1769636929231-3cd7f853d038 | @jadonjohnson |
| c-adaeze (coordinator) | 1530785602389-07594beb8b73 | @princearkman |
| c-ngozi (coordinator) | 1531123414780-f74242c2b052 | @princearkman |
| c-bayo (coordinator) | 1633379335896-c2a6813cb9e5 | @chuxiedaniels |

**Licence:** the [Unsplash License](https://unsplash.com/license): free for commercial use and no attribution required (we credit anyway). Don't sell the photos unaltered, don't compile them into a competing image service, and don't imply that anyone pictured endorses MyAlárinà. None are Unsplash+ images.

**Welcome video (2026-12-20, owner):** the welcome screen's background is the Pexels clip [7741779](https://www.pexels.com/video/a-couple-date-in-the-park-7741779/), "A Couple Date In The Park" by Polina Tankilevitch, under the [Pexels License](https://www.pexels.com/license/). It's bundled as `apps/mobile/assets/video/welcome-bg.mp4` (cropped around the couple to 700×900, silent, re-encoded) with a still `welcome-bg-poster.jpg` for reduced motion. It fills the top of the screen and fades into the ink behind the words, with no names or captions that suggest the people pictured are members or met here. The earlier welcome (the app's four screens in a phone) is one switch away: `WELCOME` in `apps/mobile/src/app/sign-in.tsx`.

**Selection rules:**

- adults only, warm and modern;
- no exoticised "queen" or fantasy styling;
- no sensual poses;
- no images that look like a real public figure.

## Illustration rules (privacy)

- **People** (`Person` in `components/art.tsx`) are generic, faceless figures used in onboarding and empty states. They never stand for a member.
- **Match and chat cards** use **abstract adire art** (`AdireArt`). It is derived from an opaque id, so it says nothing about the person's gender, skin tone or looks, and it can't be mistaken for a blurred photo of them.
- **Member photos** are not supported yet: that needs private storage and per-stage disclosure (ADR 0005). Until then, no screen shows a real photo before both people say yes.

## Motion

**The motion standard for all three apps is [`motion.md`](motion.md)** (owner, 2026-12-22): durations, stagger, exits, the Doherty, Fitts and Hick laws, and the shared patterns (tab glide, hold to confirm, button to progress, toast stack, ink wipe and the rest). Follow it for every new screen and restyle.

- **The ambient field** (`components/ambient-field.tsx`, three.js) is a slow field of points that link up as they drift near each other.
  - three.js loads only on the pages that use it.
  - The pixel ratio is capped at 1.5.
  - It pauses when off-screen or in a background tab.
  - With reduced motion it draws one still frame.
- **Other motion** uses CSS: cards rise in, and the hero collage floats gently.

## Motion system (round 2)

- **Screen changes:** a soft fade on every navigation, from `app/template.tsx`. It is opacity-only, so the fixed tab bar never jumps.
- **Tab bar:** lives in the root layout, so its active pill springs from tab to tab.
- **Buttons:** spring easing (`--ease-spring`), a slight lift on hover and a press-down on tap.
- **Stories:** `app/introductions/match-stories.tsx` reviews waiting introductions full-screen.
  - You move between them with buttons and tap zones only: no swiping, and nothing advances on its own.
  - "Not for me" needs a second tap.
  - It shows only what the introduction already discloses.
- **Celebration:** `components/mutual-celebration.tsx` plays when both people say yes.
  - three.js particles converge, then burst.
  - The copy is discreet, and it plays once per introduction on each device (localStorage, optional).
- **Dark mode:** follows the phone's setting (`prefers-color-scheme`).
  - `snow`, `night` and `coral` stay fixed for text on artwork and for filled buttons.
  - Everything else adapts.
- **Reduced motion:** all of the above switches off, and the three.js scenes don't run.

## Obi and Phebe

The companions are our own 3D characters, modelled in code and rendered with Blender (`docs/mascot/`), not AI images. Use them only through `Mascot` and `Fuzzy` (`apps/mobile/src/ui/mascot.tsx`), straight on the page or the coral scene, never on a tinted disc or tile.

## Icons (mobile and web)

**Icons never sit on a coloured background.** No tinted discs, coloured circles or rounded tiles behind an icon. Use the bare symbol.

- Use the app's own `Icon` (`apps/mobile/src/ui/icon.tsx`: SF Symbols on iOS, Material Symbols on Android). Never use emoji, images or a new icon set.
- **List and settings rows:** a bare outline symbol, `weight="regular"`, about 20 pt, in `label` colour, in a fixed-width column (28 pt) so text lines up. See `RowIcon` on the You tab and the menu rows in `ui/action-sheet.tsx`.
- **Cards and choice tiles:** a bare symbol, 24–34 pt, coral (`tint`) or `label`. Show the chosen state on the card itself (a coral border, coral icon and text), never with a filled disc behind the icon.
- **Done or ready:** a bare `checkCircle` in green, not a check on a green disc.
- **Chevrons and "more":** bare, in `tertiaryLabel` / `secondaryLabel`.
- **Allowed exceptions:** these are controls or badges, not decoration.
  - Checkboxes and radio circles.
  - A small tick or status badge pinned to a photo or avatar.
  - Buttons that sit on top of photos and need contrast.
  - Filled action buttons (e.g. Interested).
  - Group avatar placeholders, on a neutral `fill` only, never coral.

## Colour roles (applied)

- **Coral is for actions only:** primary buttons, your own message bubbles, unread badges and links. Eyebrows, headline accents and decorative icons use **adire** indigo (`text-adire`, theme-aware).
- **Indigo leads:**
  - the active tab pill;
  - the Home "Your matches" panel, the matches banner, Stories and the celebration (deep `midnight`);
  - the other person's chat bubbles (`bg-adire/10`).
- **Marigold is rationed** to the logo dot, the full stop after your name, the setting sun, the danfo and the celebration. On indigo, secondary accents use `blush`.

## Nigerian character

MyAlárinà is for people across Nigeria, so no single city or language is the default.

- **Skyline** (`LagosSkyline`): a lagoon at dusk with a cable-stayed bridge, towers, palms and a yellow danfo. It's the one city scene so far, and its caption names cities across the country ("From Lagos to Kano, Abuja to Port Harcourt"). More city scenes would make it feel less Lagos-led.
- **Adire texture** (`AdireTexture`): faint resist-dye motifs on indigo panels.
- **City strip** (`AreaMarquee`): Lagos, Abuja, Port Harcourt, Kano, Ibadan, Enugu, Benin City, Kaduna and more, on the landing page.
- **Voice:**
  - Home greets you in Yoruba, Hausa or Igbo, rotating daily, with English beside it. Each greeting carries a `lang` attribute;
  - a light touch of Nigerian English: "No wahala", "gist";
  - "Made with care in Nigeria".

  Keep it occasional; clarity comes first. Have native speakers review the greetings before launch.

## Circle cover photos

Places and things only, never people, so a cover never hints at who is in a circle. Bundled in `apps/mobile/assets/images/covers/`; keys in `CIRCLE_COVERS` (`packages/shared/src/circles.ts`). All free under the Unsplash License (no Unsplash+).

| File | Unsplash image | Photographer |
| --- | --- | --- |
| lagos-skyline.jpg | https://images.unsplash.com/photo-1618828665347-d870c38c95c7 | Nupo Deyon Daniel |
| lagos-bridge.jpg | https://images.unsplash.com/photo-1744907895363-d351aa6019ef | Tunde Buremo |
| lagos-sunset.jpg | https://images.unsplash.com/photo-1638437155671-167865b8bd49 | Chibuzo Nwaneri |
| abuja.jpg | https://images.unsplash.com/photo-1682014867191-96c3b9b606c5 | Baqeer Gashua |
| city-fog.jpg | https://images.unsplash.com/photo-1707406534088-09c4b6958cfa | Sage David |
| books.jpg | https://images.unsplash.com/photo-1708265647368-3f6de1578461 | Laura Chouette |
| workspace.jpg | https://images.unsplash.com/photo-1758640920659-0bb864175983 | Logan Weaver |
| music.jpg | https://images.unsplash.com/photo-1545132059-a90e55c5286c | Nick Karvounis |
| campus.jpg | https://images.unsplash.com/photo-1658046006173-84fb8288ad4f | Charles Ayobami |

## Word for the day backdrops (2026-12-21)

Calm, quiet places, never people. Three per theme, rotating by day (`wordBackdrop` in `apps/mobile/src/features/word-of-the-day.tsx`); the same photo all day on the card and full screen. Each has its own dark wash (`dim`), measured so white text over the middle stays at 4.5:1 or better. Bundled in `apps/mobile/assets/images/words/` (1080×1920, metadata stripped); the three covers above (lagos-sunset, abuja, city-fog) are in the rotation too. All free under the Pexels License; no credit shown in the app.

| File | Pexels photo | Used for |
| --- | --- | --- |
| warm-blur.jpg | https://www.pexels.com/photo/6753900/ | worthy, loved |
| still-sunset.jpg | https://www.pexels.com/photo/11126226/ | worthy, loved |
| sea-horizon.jpg | https://www.pexels.com/photo/41076221/ | hopeful, open |
| hazy-hills.jpg | https://www.pexels.com/photo/12264570/ | hopeful, open, confident |
| sea-dusk.jpg | https://www.pexels.com/photo/10810434/ | patient, at peace |
| misty-mountains.jpg | https://www.pexels.com/photo/11089920/ | patient, at peace |
| sea-night.jpg | https://www.pexels.com/photo/10300988/ | confident |
