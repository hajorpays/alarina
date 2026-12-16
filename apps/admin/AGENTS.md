# apps/admin — MyAlárinà staff dashboard

A separate Next.js 15 app (port 3001) for staff only. Members never use it (they use the phone app
or its web build). It calls the same `/api/v1` through a same-origin proxy (`next.config.ts`), so
the session cookie stays first-party. Read the repo `CLAUDE.md` first: least privilege, no routine
reading of private chats, never reveal who reported or declined, audit everything.

## Look and motion

Smoky glass bento tiles in a dim "room" (dark by default), with a light theme. Inspired by the
owner's reference videos: thin icon rail with a stretchy highlight, ⌘K search bar, solid colour
tiles for what needs action, stacked bar charts, week × hour grid, floating pill tabs, live
appearance settings. Keep copy short and encouraging (never "Nothing here" / "No …").

## The kit (use it; don't restyle per page)

| Import | What |
| --- | --- |
| `@/components/shell/page` | `Page` (title, sub, chips, actions) — wrap every section; `RequireSection href` hides a section from the wrong roles |
| `@/components/ui/tile` | `Tile` (tone `glass`/`mint`/`coral`/`sand`/`sky`/`ink`/`accent`, `interactive`, `layoutId` for morphing into a panel), `TileHead` |
| `@/motion/stagger` | `Stagger` — wrap a grid; children rise in one after another |
| `@/components/ui/controls` | `Button` (`primary`/`glass`/`ghost`/`danger`, `busy`, `icon`), `IconButton` (needs `label`), `Chip` (`ok`/`warn`/`bad`/`accent`/`neutral`), `Switch`, `Slider`, `Input`, `Field` |
| `@/components/ui/tabs` | `Segmented` (Day/Week/Month), `PillTabs` (floating bottom tabs for a section's sub-views) |
| `@/components/ui/data` | `CountUp` (`null` → "—", never 0), `Ring`, `Stat`, `Skeleton`, `Empty`, `ErrorNote`, `useNow` |
| `@/components/ui/charts` | `StackedBars`, `AreaTrend`, `Heatmap` (7×24, `null` cells hatched as suppressed) |
| `@/components/ui/table` | `DataTable` + `columns<Row>()` (TanStack Table **v9** — define columns at module scope) |
| `@/components/ui/sheet` | `Sheet` — right-side panel or `side="center"` dialog |
| `@/lib/query` | `useApi(path)`, `useApiPages(path)` (cursor `{items,nextCursor}`), `useApiAction(method, fixedPath, invalidate)` (variables = body), `useApiRequest(v => ({ method, path, body }), invalidate)` when an id goes in the path — **never put an id in the body**: the API refuses unknown fields |
| `@/components/ui/confirm` | `ConfirmSheet` (the "ask first" dialog naming the effect), `ActionError` (API refusal, with "Sign in again" for `REAUTH_REQUIRED`), `needsReauth` |
| `@/lib/session` | `useStaff()` → `{ me, roles, has(...roles) }` |
| `@/lib/format` | `ago`, `day`, `dayTime`, `shortId`, `roleLabel`, `greeting` |
| `sonner` | `toast.success('Case resolved')` after actions |
| `lucide-react` | Icons (bare, never on tinted discs) |

Colours: Tailwind tokens `bg`, `fg`, `fg-soft`, `fg-faint`, `edge`, `accent`, `accent-fg`,
`accent-soft`, `tile-*`, `ok`, `warn`, `bad`; radii `rounded-tile`/`rounded-card`/`rounded-ctl`/
`rounded-pill`. Glass: `glass`, `glass-strong`. Animations must respect `useCalm()`.

## Rules

- Types come from `@alarina/shared`; never invent fields — read the API controller/service.
- Show only what the API returns for that role; don't work around a 403. Handle `REAUTH_REQUIRED`
  by telling the person to sign in again.
- Destructive or irreversible staff actions ask first in a `Sheet side="center"` and name the effect.
- Missing data shows "—", suppressed analytics cells show as hidden, never as zero.
- No member photos or chat content outside an opened safety case (ADR 0052 report media).
- Section code lives in `src/app/<section>/` plus `src/features/<section>/` if it grows.
