# 0063 — The admin dashboard: a separate staff web app

Status: Accepted (product owner, 2026-12-12)

## Context

Staff can't use the phone app (ADR 0054), and the website's few staff pages were plain forms
bolted onto the public site. The product owner asked for a detailed web admin dashboard and
shared reference videos of a smart-home dashboard: smoky glass bento tiles, a thin icon rail with
a stretchy highlight, coloured tiles, live charts, floating pill tabs and appearance settings.
They asked for the same animations, in Alárinà's own look, not a copy of that template.

## Decision

1. **A separate app, `apps/admin`.** Next.js 15 on its own domain (e.g. `admin.<domain>`),
   never linked from the public site. It calls the same `/api/v1` through a same-origin proxy,
   so the session cookie stays first-party. The website's staff pages move here.
2. **Staff only, enforced by the API.** Staff sign in with an email code, then an authenticator
   code each session (ADR 0050). The rail shows only the sections a person's roles can use, but
   every route is still checked by the API's `@Roles`; the dashboard never works around a 403.
   A member who signs in sees "Staff only".
3. **Sections:** Overview (adapts to roles), Members (exact lookup, ADR 0062), Safety, Verification,
   Support, Circles, Analytics, Operations (pause switches, matching, lists), Audit log, Staff and
   Settings. Member photos and chat content appear only inside an opened safety case, as before.
4. **Look and motion.** Smoky glass in a dim room (dark by default, light available), solid
   colour tiles for what needs action, Alárinà coral as the default accent. Settings changes the
   theme, accent palette, glass tint, corner roundness and calm motion, saved in the browser only.
   Animations: GSAP for the stretchy rail highlight and staggered entrances; Motion for tiles that
   morph into panels, page blur transitions, sliding tab indicators and counting numbers. All
   honour the OS reduced-motion setting and Settings › Calm motion.
5. **Libraries, admin app only:** GSAP, Motion, Recharts, Radix UI, cmdk, next-themes, sonner,
   TanStack Query and Table, date-fns, lucide-react, Playwright. The website and phone app stay
   as light as they were.
6. **Security as the website:** per-request nonce CSP, no framing, `noindex`, `no-store`,
   no referrer. The API's `WEB_ORIGINS` must list the admin origin.

## Consequences

- Staff work happens on a surface built for it, apart from the member and public sites.
- Two Next.js apps to deploy instead of one (one more Railway service).
- The old staff pages in `apps/web` are retired once the dashboard is live.
