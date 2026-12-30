import { api, onboard, signInNamed, type TestContext } from './helpers';

/**
 * Broken object-level authorisation probe (OWASP API1, ADR 0050).
 *
 * Call it at the end of a test that has built a world of other people's circles, chats,
 * introductions, recommendations and so on. It collects every id in the database, then signs up
 * a stranger ("Mallory", a complete single with no friends, circles or history) and sends every
 * member route that takes an id with every one of those ids. Routes are read from the running
 * app, so a route added later is probed too.
 *
 * A stranger must never succeed on someone else's object. The few routes where a stranger may
 * legitimately act on an id they learned (asking to join a listed circle, say) are listed in
 * STRANGER_MAY, and even there the answer must hold nothing private.
 */

/** Routes whose ids are bearer secrets (link tokens) or not object ids at all. */
const SKIP = [
  /^\/api\/v1\/admin\//,
  /\/:token\b/,
  /\/:reference\b/,
  /^\/api\/v1\/(operations|review|safety\/review|verification\/reviews|analytics|support)\b/,
];

/**
 * Bodies that pass validation, so a request reaches the ownership check instead of stopping at a
 * 400. Keyed by "METHOD /path".
 */
const BODIES: Record<string, object> = {
  // ADR 0078: Safe First Date.
  'POST /api/v1/conversations/:id/date-plans': { startsAt: new Date(Date.now() + 7 * 86_400_000).toISOString(), place: 'Nok by Alara' },
  'POST /api/v1/date-plans/:id/share': { friendId: '{SELF}' },
  'POST /api/v1/date-plans/:id/check-in': { safe: true },
  'POST /api/v1/date-plans/:id/location': { lat: 6.4281, lng: 3.4219, accuracy: 20 },
  'POST /api/v1/conversations/:id/introductions': { friendId: '{SELF}' },
  'POST /api/v1/friend-introductions/:id/respond': { sure: true },
  // ADR 0057: snap-style chat.
  'PATCH /api/v1/conversations/:id/messages/:messageId': { text: 'Edited' },
  'POST /api/v1/conversations/:id/stickers': { sticker: 'heart' },
  'PUT /api/v1/conversations/:id/photos': { allow: true },
  'PATCH /api/v1/trusted-circle/:id': { permission: 'TRUSTED_MATCHMAKER' },
  'POST /api/v1/recommendations/:id/accept': { shareNote: false },
  'PATCH /api/v1/recommendations/:id': { shareNote: true },
  'POST /api/v1/network-referrals/:id/suggest': { ref: 'circle:{ID}' },
  'POST /api/v1/circles/mine/requests/:memberId': { decision: 'APPROVE', vouch: 'THROUGH_FRIEND' },
  'POST /api/v1/circles/mine/visit-requests/:id': { approve: true },
  'DELETE /api/v1/circles/mine/members/:memberId': { reason: 'NOT_A_FIT' },
  'POST /api/v1/circles/pass-offers/:offerId/respond': { accept: true },
  'POST /api/v1/circles/mine/sister/:id/respond': { accept: true },
  'POST /api/v1/circles/:circleId/join': { shareProfile: true, single: true },
  'POST /api/v1/circles/:circleId/bring-in': { userId: '{SELF}' },
  'POST /api/v1/discover/:userId': { circleId: '{CIRCLE}', action: 'INTERESTED' },
  'POST /api/v1/interests/:id/respond': { accept: true },
  'POST /api/v1/friends/requests/:id/respond': { accept: true },
  'POST /api/v1/conversations/:id/messages': { text: 'hello' },
  'PUT /api/v1/conversations/:id/timer': { seconds: 86_400 },
  'PATCH /api/v1/conversations/:id/prefs': { archived: true },
  'POST /api/v1/conversations/:id/messages/delete': { ids: ['{ID}'], forEveryone: false },
  'POST /api/v1/conversations/:id/messages/star': { ids: ['{ID}'], starred: true },
  'PUT /api/v1/conversations/:id/messages/:messageId/reaction': { emoji: '❤️' },
  'POST /api/v1/help/requests/:id/messages': { message: 'hello' },
  'POST /api/v1/admin/help/:id/reply': { message: 'hello' },
  'POST /api/v1/circles/mine/set-ups/:id/send': { name: 'Tolu', email: 'tolu.probe@example.com' },
};

/** Query strings some routes need to get past validation. */
const QUERIES: Record<string, string> = {
  'POST /api/v1/conversations/:id/media': '?kind=PHOTO',
};

/**
 * What a stranger may do with an id they know, and why. Everything else must fail.
 * Kept short on purpose: each entry is a decision, checked against the ADRs.
 */
const STRANGER_MAY: Record<string, string> = {
  // ADR 0033/0036: anyone who can see an open PUBLIC circle may visit or ask to join it. The answer
  // is only the stranger's own eligibility (canSee() refuses PRIVATE, FRIENDS and unopened ones).
  'GET /api/v1/circles/:circleId/visit': 'open public circle',
  'POST /api/v1/circles/:circleId/visit': 'open public circle',
  'POST /api/v1/circles/:circleId/join': 'open public circle (a request the coordinator decides)',
  // The same card the directory shows (name, coordinator, bio, member band) for a listed circle;
  // unlisted, private and friends-only circles answer 404 (CirclesService.summary).
  'GET /api/v1/circles/:circleId/summary': 'listed circle card, as in the directory',
};

export interface ProbeHit {
  route: string;
  id: string;
  status: number;
  code?: string;
  body: string;
}

interface Layer {
  route?: { path: string; methods: Record<string, boolean> };
  handle?: { stack?: Layer[] };
}

/** Every `METHOD /path` with a path parameter that the app serves. */
export function idRoutes(ctx: TestContext): { method: string; path: string }[] {
  const app = ctx.app.getHttpAdapter().getInstance() as { router?: { stack: Layer[] }; _router?: { stack: Layer[] } };
  const stack = (app.router ?? app._router)!.stack;
  const out: { method: string; path: string }[] = [];
  const walk = (layers: Layer[]) => {
    for (const l of layers) {
      if (l.route) {
        for (const [m, on] of Object.entries(l.route.methods)) {
          if (on && m !== '_all') out.push({ method: m.toUpperCase(), path: l.route.path });
        }
      } else if (l.handle?.stack) walk(l.handle.stack);
    }
  };
  walk(stack);
  // Routes whose only parameter is a photo slot act on the caller's own photos.
  const hasId = (p: string) => /\/:(?!position\b)[A-Za-z]+/.test(p);
  return out.filter((r) => hasId(r.path) && !SKIP.some((s) => s.test(r.path)));
}

/** Every uuid id in the database right now (the world before Mallory exists). */
export async function allIds(ctx: TestContext): Promise<string[]> {
  const tables = await ctx.prisma.$queryRawUnsafe<{ table_name: string }[]>(
    `SELECT table_name FROM information_schema.columns
     WHERE table_schema = 'public' AND column_name = 'id' AND data_type IN ('uuid', 'text')
       AND table_name NOT IN ('audit_logs', 'consent_records', '_prisma_migrations')`,
  );
  const ids = new Set<string>();
  for (const { table_name } of tables) {
    const rows = await ctx.prisma.$queryRawUnsafe<{ id: string }[]>(`SELECT id::text AS id FROM "${table_name}" LIMIT 200`);
    for (const r of rows) if (/^[0-9a-f-]{36}$/.test(r.id)) ids.add(r.id);
  }
  return [...ids];
}

/**
 * Runs the probe and returns every request that succeeded (2xx) or stopped at validation (400,
 * which means the ownership check was never reached and BODIES needs an entry).
 */
export async function probeAsStranger(ctx: TestContext, phoneSuffix = '9001'): Promise<{ hits: ProbeHit[]; unchecked: string[]; requests: number }> {
  const ids = await allIds(ctx);
  const routes = idRoutes(ctx);
  const cookie = await signInNamed(ctx, `0809 999 ${phoneSuffix}`, `+234809999${phoneSuffix}`, 'Mallory');
  await onboard(ctx, cookie).catch(() => undefined);
  const m = api(ctx, cookie);
  const selfId = (await m.get('/auth/me').expect(200)).body.id as string;
  const circles = await ctx.prisma.circle.findMany({ select: { id: true }, take: 1 });
  const fill = (body: object, id: string) =>
    JSON.parse(JSON.stringify(body).replaceAll('{ID}', id).replaceAll('{SELF}', selfId).replaceAll('{CIRCLE}', circles[0]?.id ?? id)) as object;

  const hits: ProbeHit[] = [];
  const unchecked = new Set<string>();
  let requests = 0;
  for (const r of routes) {
    const key = `${r.method} ${r.path}`;
    const rel = r.path.replace(/^\/api\/v1/, '');
    for (const id of ids) {
      const path = rel.replace(/:position\b/, '1').replace(/:[A-Za-z]+/g, id) + (QUERIES[key] ?? '');
      const body = fill(BODIES[key] ?? {}, id);
      const res =
        r.method === 'GET'
          ? await m.get(path)
          : r.method === 'POST'
            ? await m.post(path, body)
            : r.method === 'PATCH'
              ? await m.patch(path, body)
              : r.method === 'PUT'
                ? await m.put(path, body)
                : await m.del(path, Object.keys(body).length ? body : undefined);
      requests++;
      const code = (res.body as { code?: string } | undefined)?.code;
      if (res.status === 400 && (code === 'VALIDATION_FAILED' || code === undefined)) {
        unchecked.add(key);
        break; // the same body fails the same way for every id
      }
      if (res.status < 300 && !STRANGER_MAY[key]) {
        hits.push({ route: key, id, status: res.status, code, body: JSON.stringify(res.body ?? '').slice(0, 300) });
      }
    }
  }
  return { hits, unchecked: [...unchecked], requests };
}
