import { fakeJpeg } from './jpeg-fixtures';
import { api, createTestApp, H, onboard, resetDb, signInNamed, type TestContext } from './helpers';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 941 00${String(n).padStart(2, '0')}`,
  e164: `+23480394100${String(n).padStart(2, '0')}`,
  name,
});
const AY = p(1, 'Ayo'); // coordinator
const J = p(2, 'John');
const K = p(3, 'Kunle');
const T = p(4, 'Tolani'); // AY's friend, not in the circle
const R = p(5, 'Mrs Bello'); // married friend

type Api = ReturnType<typeof api>;
interface Who {
  cookie: string;
  a: Api;
  id: string;
}

/** A coordinator offers a friend outside the circle a pass for a few days (ADR 0049). */
describe('Pass offers for friends outside the circle', () => {
  let ctx: TestContext;
  jest.setTimeout(120_000);

  beforeAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = 'WOMAN:MAN,MAN:WOMAN';
    process.env.REQUIRE_ID_VERIFICATION = 'false';
    process.env.REQUIRE_PHOTO = 'true';
    process.env.PLATFORM_PROPOSALS = 'false';
    ctx = await createTestApp();
  });
  afterAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = '';
    process.env.REQUIRE_ID_VERIFICATION = 'true';
    process.env.REQUIRE_PHOTO = 'false';
    process.env.PLATFORM_PROPOSALS = 'true';
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
  });

  async function person(who: Person): Promise<Who> {
    const cookie = await signInNamed(ctx, who.phone, who.e164, who.name);
    const id = (await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: who.name } })).id;
    return { cookie, a: api(ctx, cookie), id };
  }
  async function single(who: Person, gender: 'WOMAN' | 'MAN'): Promise<Who> {
    const w = await person(who);
    await onboard(ctx, w.cookie);
    await w.a.patch('/participants/me/preferences', { partnerAreas: [], dealBreakers: [] }).expect(200);
    await w.a.patch('/participants/me/basics', { gender, seekingGender: gender === 'WOMAN' ? 'MAN' : 'WOMAN' }).expect(200);
    await ctx.http().put('/api/v1/participants/me/photos/0').set(H).set('Cookie', w.cookie).set('Content-Type', 'image/jpeg').send(fakeJpeg(1080, 1350)).expect(200);
    await w.a.post('/participants/me/activate').expect(200);
    return w;
  }
  async function befriend(a: Who, b: Who) {
    const { code } = (await a.a.get('/friends/code').expect(200)).body;
    await b.a.post('/friends/requests', { code }).expect(200);
    const req = (await a.a.get('/friends/requests').expect(200)).body.find((x: { userId: string }) => x.userId === b.id);
    await a.a.post(`/friends/requests/${req.id}/respond`, { accept: true }).expect(204);
  }
  /** AY (married) runs a circle with John and Kunle, who are shown to visitors. */
  async function setup() {
    const ay = await person(AY);
    await ay.a.put('/participants/me/relationship-status', { status: 'MARRIED' }).expect(200);
    const j = await single(J, 'MAN');
    const k = await single(K, 'MAN');
    const t = await single(T, 'WOMAN');
    for (const f of [j, k, t]) await befriend(ay, f);
    const circle = (await ay.a.put('/circles/mine', { members: [j, k].map((f) => ({ userId: f.id, vouch: 'KNOWN_PERSONALLY' })) }).expect(200)).body.circle;
    for (const f of [j, k]) {
      await f.a.post(`/circles/${circle.id}/invite/accept`).expect(200);
      await f.a.patch(`/circles/${circle.id}/membership`, { showToVisitors: true }).expect(200);
    }
    return { ay, j, k, t, circleId: circle.id as string };
  }
  // People from this circle in their Discover.
  const cards = async (who: Who, circleId: string) =>
    ((await who.a.get('/discover').expect(200)).body.cards as { userId: string; circleId?: string | null }[]).filter((c) => c.circleId === circleId).map((c) => c.userId);

  it('Tola says yes and browses for the days AY chose; AY only ever sees "Offered"', async () => {
    const { ay, j, k, t, circleId } = await setup();
    expect(await cards(t, circleId)).toEqual([]);

    const mine = (await ay.a.post('/circles/mine/pass-offers', { circleId, friendId: t.id, days: 3 }).expect(200)).body;
    expect(mine.passOffers).toEqual([expect.objectContaining({ userId: t.id, days: 3 })]);
    await ay.a.post('/circles/mine/pass-offers', { circleId, friendId: t.id, days: 7 }).expect(409);
    await ay.a.post('/circles/mine/pass-offers', { circleId, friendId: t.id, days: 2 }).expect(400);
    await ay.a.post('/circles/mine/pass-offers', { circleId, friendId: j.id, days: 1 }).expect(409); // already a member

    const offers = (await t.a.get('/circles/pass-offers').expect(200)).body;
    expect(offers).toEqual([expect.objectContaining({ circleId, days: 3 })]);
    expect((await t.a.get(`/circles/friends/${ay.id}`).expect(200)).body.circles[0].passOffer).toMatchObject({ days: 3 });
    // Nothing until she says yes.
    expect(await cards(t, circleId)).toEqual([]);

    const before = JSON.stringify((await ay.a.get('/circles/mine').expect(200)).body.circle);
    expect((await t.a.post(`/circles/pass-offers/${offers[0].id}/respond`, { accept: true }).expect(200)).body).toEqual([]);
    const seen = await cards(t, circleId);
    expect(seen).toEqual(expect.arrayContaining([j.id, k.id]));
    const pass = await ctx.prisma.circlePass.findFirstOrThrow({ where: { seekerId: t.id } });
    const days = (pass.expiresAt.getTime() - pass.grantedAt.getTime()) / 86_400_000;
    expect(days).toBeCloseTo(3, 1);

    // AY's view looks the same as before her answer: still "Offered", no visitor listed.
    const after = (await ay.a.get('/circles/mine').expect(200)).body.circle;
    expect(JSON.stringify(after)).toBe(before);
    expect(after.visitors).toEqual([]);

    // Taking it back ends her pass.
    await ay.a.del(`/circles/mine/pass-offers/${offers[0].id}`).expect(200);
    expect(await cards(t, circleId)).toEqual([]);
  });

  it('a "Not now" is never shown, and married friends never see an offer', async () => {
    const { ay, t, circleId } = await setup();
    const r = await person(R);
    await r.a.put('/participants/me/relationship-status', { status: 'MARRIED' }).expect(200);
    await befriend(ay, r);

    const before = (await ay.a.post('/circles/mine/pass-offers', { circleId, friendId: t.id, days: 1 }).expect(200)).body;
    const [o] = (await t.a.get('/circles/pass-offers').expect(200)).body;
    await t.a.post(`/circles/pass-offers/${o.id}/respond`, { accept: false }).expect(200);
    expect((await ay.a.get('/circles/mine').expect(200)).body.circle.passOffers).toEqual(before.passOffers);
    expect((await t.a.get('/circles/pass-offers').expect(200)).body).toEqual([]);
    await t.a.post(`/circles/pass-offers/${o.id}/respond`, { accept: true }).expect(404);

    // Offering to a married friend looks the same to AY, but she never sees it and can't accept.
    await ay.a.post('/circles/mine/pass-offers', { circleId, friendId: r.id, days: 7 }).expect(200);
    expect((await r.a.get('/circles/pass-offers').expect(200)).body).toEqual([]);
    const ro = await ctx.prisma.circlePassOffer.findFirstOrThrow({ where: { friendId: r.id } });
    await r.a.post(`/circles/pass-offers/${ro.id}/respond`, { accept: true }).expect(403);
  });

  it('only for your own circle and your friends; nobody else can answer', async () => {
    const { ay, j, t, circleId } = await setup();
    const stranger = await single(p(6, 'Sade'), 'WOMAN');
    await ay.a.post('/circles/mine/pass-offers', { circleId, friendId: stranger.id, days: 1 }).expect(404);
    await j.a.post('/circles/mine/pass-offers', { circleId, friendId: t.id, days: 1 }).expect(404);
    await ay.a.post('/circles/mine/pass-offers', { circleId, friendId: t.id, days: 1 }).expect(200);
    const o = await ctx.prisma.circlePassOffer.findFirstOrThrow({ where: { friendId: t.id } });
    await j.a.post(`/circles/pass-offers/${o.id}/respond`, { accept: true }).expect(404);
    await j.a.del(`/circles/mine/pass-offers/${o.id}`).expect(404);
    // Her own visits aren't held back by an offer pass.
    await t.a.post(`/circles/pass-offers/${o.id}/respond`, { accept: true }).expect(200);
    const log = await ctx.prisma.auditLog.findMany({ where: { action: { startsWith: 'circle.pass_offer' }, targetId: o.id } });
    expect(log.map((l) => l.action).sort()).toEqual(['circle.pass_offer_accepted', 'circle.pass_offered']);
  });

  it('a pass link: someone new signs up, opens it, and their pass starts; it works once', async () => {
    const { ay, j, k, circleId } = await setup();
    const link = (await ay.a.post('/circles/mine/pass-links', { circleId, days: 7 }).expect(200)).body;
    expect(link.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    await ay.a.post('/circles/mine/pass-links', { circleId, days: 5 }).expect(400);
    await j.a.post('/circles/mine/pass-links', { circleId, days: 1 }).expect(404);
    const shown = (await ay.a.get('/circles/mine').expect(200)).body.circle.passLinks;
    expect(shown).toEqual([expect.objectContaining({ days: 7 })]);

    // Someone new: not friends with AY, not set up yet.
    const n = await person(p(7, 'Ngozi'));
    const first = (await n.a.post('/circles/pass-links/claim', { token: link.token }).expect(200)).body;
    expect(first).toMatchObject({ circleId, ownerName: 'Ayo', days: 7, status: 'WAITING' });
    expect((await n.a.get(`/circles/friends/${ay.id}`).expect(200)).body.userId).toBe(ay.id);
    // Now opened: it leaves AY's links and shows as an offer, like any other.
    const mine = (await ay.a.get('/circles/mine').expect(200)).body.circle;
    expect(mine.passLinks).toEqual([]);
    expect(mine.passOffers).toEqual([expect.objectContaining({ userId: n.id, days: 7 })]);

    // Nobody else can use it.
    const other = await person(p(8, 'Bisi'));
    await other.a.post('/circles/pass-links/claim', { token: link.token }).expect(404);

    // She sets up, opens it again, and her pass starts.
    await n.a.put('/participants/me/relationship-status', { status: 'SINGLE' }).expect(200);
    await onboard(ctx, n.cookie);
    await n.a.patch('/participants/me/preferences', { partnerAreas: [], dealBreakers: [] }).expect(200);
    await n.a.patch('/participants/me/basics', { gender: 'WOMAN', seekingGender: 'MAN' }).expect(200);
    await ctx.http().put('/api/v1/participants/me/photos/0').set(H).set('Cookie', n.cookie).set('Content-Type', 'image/jpeg').send(fakeJpeg(1080, 1350)).expect(200);
    await n.a.post('/participants/me/activate').expect(200);
    expect((await n.a.post('/circles/pass-links/claim', { token: link.token }).expect(200)).body.status).toBe('STARTED');
    expect(await cards(n, circleId)).toEqual(expect.arrayContaining([j.id, k.id]));
    const pass = await ctx.prisma.circlePass.findFirstOrThrow({ where: { seekerId: n.id } });
    expect((pass.expiresAt.getTime() - pass.grantedAt.getTime()) / 86_400_000).toBeCloseTo(7, 1);
    // AY still just sees "Offered".
    expect((await ay.a.get('/circles/mine').expect(200)).body.circle.visitors).toEqual([]);
  });

  it('a married person who opens a pass link is a friend, never shown a pass; links can be stopped', async () => {
    const { ay, circleId } = await setup();
    const link = (await ay.a.post('/circles/mine/pass-links', { circleId, days: 1 }).expect(200)).body;
    const r = await person(R);
    await r.a.put('/participants/me/relationship-status', { status: 'MARRIED' }).expect(200);
    expect((await r.a.post('/circles/pass-links/claim', { token: link.token }).expect(200)).body.status).toBe('NOT_FOR_YOU');
    expect((await r.a.get('/circles/pass-offers').expect(200)).body).toEqual([]);

    const stop = (await ay.a.post('/circles/mine/pass-links', { circleId, days: 3 }).expect(200)).body;
    const id = (await ay.a.get('/circles/mine').expect(200)).body.circle.passLinks[0].id;
    const after = (await ay.a.del(`/circles/mine/pass-links/${id}`).expect(200)).body;
    expect(after.passLinks).toEqual([]);
    const n = await person(p(9, 'Funke'));
    await n.a.post('/circles/pass-links/claim', { token: stop.token }).expect(404);
    await n.a.post('/circles/pass-links/claim', { token: 'x'.repeat(43) }).expect(404);
  });
});
