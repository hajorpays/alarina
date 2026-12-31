This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Design rules (from the product owner, do not break)

- **No coloured backgrounds behind icons.** Use the bare `Icon` from `src/ui/icon.tsx`: outline, one size and one colour per context. The full rule and its few exceptions (checkboxes, photo badges, buttons on photos) are in [`docs/brand.md` › Icons](../../docs/brand.md#icons-mobile-and-web).
- **Encouraging copy only.** Never use empty or status lines like "Nobody's waiting", "No friends yet" or "Nothing here". Say what's good or what to do next. Privacy promises ("Nobody can search for you") are fine.
- **Never a dead end.** If a flow needs something the person doesn't have yet (a friend, a circle, a photo), say so before the first step and give one tap to get it. Never halfway through.
- **Motion follows [`docs/motion.md`](../../docs/motion.md)** (owner, 2026-12-22): tokens and helpers from `src/ui/motion.tsx` (`DUR`, `stagger(i)` at 50 ms, `exitMs`, `useFamiliar`, `Pulse`, `Liquid`, `foldAway`/`closeGap`), plus `HoldButton` for deletes, `SearchExpand`, `AvatarStack`; busy buttons fill as a progress bar; exits shorter than entrances; respond within 100 ms, show progress past 400 ms; Fitts and Hick for layout. Never ad-hoc durations.
- **Tabs animate subtly, always.** Segmented controls, tab pills and tab bars glide in about 180 ms with an ease-out (no springs, no bounce, no overshoot, no scaling). Owner, 2026-12-18.
- Flat coral, no gradients on UI chrome. (The one exception: the coral scene behind the questions before sign-up and the guided setup, `src/features/scene.tsx`, ADRs 0082 and 0039.) Minimal copy. No grids or mosaics of photos of people (the exception: the chat gallery, which shows the member's own phone photos to pick from, owner 2026-12-18).
