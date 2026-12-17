import { fakeJpeg } from './jpeg-fixtures';
import { api, createTestApp, H, onboard, resetDb, signInNamed, type TestContext } from './helpers';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 942 00${String(n).padStart(2, '0')}`,
  e164: `+23480394200${String(n).padStart(2, '0')}`,
  name,
});
const AY = p(1, 'Ayo'); // coordinator, married
const J = p(2, 'John');
const K = p(3, 'Kunle');
const T = p(4, 'Tolani'); // AY's friend, free
const F = p(5, 'Folake'); // AY's friend, Plus

type Api = ReturnType<typeof api>;
interface Who {
  cookie: string;
  a: Api;
  id: string;
}
const DAY = 86_400_000;

/** Circle passes on tap (ADR 0065 §2.7): more visits, longer passes, asks first, never a label. */
describe('Plus: circle passes', () => {
  let ctx: TestContext;
  jest.setTimeout(180_000);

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
  async function givePlus(who: Who) {
    await ctx.prisma.entitlement.create({
      data: { userId: who.id, source: 'MOCK', plan: 'monthly', startsAt: new Date(Date.now() - DAY), endsAt: new Date(Date.now() + 30 * DAY), externalRef: `test:${who.id}` },
    });
  }
  /** Move someone's visitor pass back in time, as if they'd visited `days` ago. */
  async function visitedDaysAgo(who: Who, circleId: string, days: number) {
    const pass = await ctx.prisma.circlePass.findFirstOrThrow({ where: { circleId, seekerId: who.id } });
    const at = new Date(Date.now() - days * DAY);
    await ctx.prisma.circlePass.update({ where: { id: pass.id }, data: { grantedAt: at, expiresAt: new Date(at.getTime() + DAY) } });
  }
  const hoursOf = (iso: string) => (new Date(iso).getTime() - Date.now()) / 3_600_000;

  /** AY (married) runs a circle with John and Kunle; Tolani (free) and Folake (Plus) are AY's friends. */
  async function setup() {
    const ay = await person(AY);
    await ay.a.put('/participants/me/relationship-status', { status: 'MARRIED' }).expect(200);
    const j = await single(J, 'MAN');
    const k = await single(K, 'MAN');
    const t = await single(T, 'WOMAN');
    const f = await single(F, 'WOMAN');
    for (const x of [j, k, t, f]) await befriend(ay, x);
    const circle = (await ay.a.put('/circles/mine', { members: [j, k].map((x) => ({ userId: x.id, vouch: 'KNOWN_PERSONALLY' })) }).expect(200)).body.circle;
    for (const x of [j, k]) {
      await x.a.post(`/circles/${circle.id}/invite/accept`).expect(200);
      await x.a.patch(`/circles/${circle.id}/membership`, { showToVisitors: true }).expect(200);
    }
    await givePlus(f);
    return { ay, j, k, t, f, circleId: circle.id as string };
  }

  it('automatic passes: 3 days with Plus, 24 hours free; the visit view says which', async () => {
    const { t, f, circleId } = await setup();
    expect((await t.a.get(`/circles/${circleId}/visit`).expect(200)).body).toMatchObject({ blocked: null, passHours: 24, plusSooner: false });
    expect((await f.a.get(`/circles/${circleId}/visit`).expect(200)).body).toMatchObject({ blocked: null, passHours: 72, plusSooner: false });

    const free = (await t.a.post(`/circles/${circleId}/visit`).expect(200)).body;
    expect(hoursOf(free.pass.expiresAt)).toBeGreaterThan(23.5);
    expect(hoursOf(free.pass.expiresAt)).toBeLessThanOrEqual(24);
    const plus = (await f.a.post(`/circles/${circleId}/visit`).expect(200)).body;
    expect(hoursOf(plus.pass.expiresAt)).toBeGreaterThan(71.5);
    expect(hoursOf(plus.pass.expiresAt)).toBeLessThanOrEqual(72);
  });

  it('more visits: free waits a month per circle (PLUS_REQUIRED after a week), Plus a week (the usual refusal)', async () => {
    const { t, f, circleId } = await setup();
    await t.a.post(`/circles/${circleId}/visit`).expect(200);
    await f.a.post(`/circles/${circleId}/visit`).expect(200);

    // Three days on: nobody can visit again yet, and Plus wouldn't change that.
    await visitedDaysAgo(t, circleId, 3);
    await visitedDaysAgo(f, circleId, 3);
    expect((await t.a.get(`/circles/${circleId}/visit`).expect(200)).body).toMatchObject({ blocked: 'RECENT', plusSooner: false });
    expect((await t.a.post(`/circles/${circleId}/visit`).expect(409)).body.code).toBe('VISIT_NOT_POSSIBLE');
    expect((await f.a.get(`/circles/${circleId}/visit`).expect(200)).body).toMatchObject({ blocked: 'RECENT', plusSooner: false });
    expect((await f.a.post(`/circles/${circleId}/visit`).expect(409)).body.code).toBe('VISIT_NOT_POSSIBLE');

    // Ten days on: Plus visits again; free is told it's a Plus thing.
    await visitedDaysAgo(t, circleId, 10);
    await visitedDaysAgo(f, circleId, 10);
    expect((await t.a.get(`/circles/${circleId}/visit`).expect(200)).body).toMatchObject({ blocked: 'RECENT', plusSooner: true });
    const refused = (await t.a.post(`/circles/${circleId}/visit`).expect(403)).body;
    expect(refused).toMatchObject({ code: 'PLUS_REQUIRED', feature: 'PASSES' });
    expect(await ctx.prisma.circlePass.count({ where: { seekerId: t.id } })).toBe(1);

    expect((await f.a.get(`/circles/${circleId}/visit`).expect(200)).body).toMatchObject({ blocked: null });
    const again = (await f.a.post(`/circles/${circleId}/visit`).expect(200)).body;
    expect(again.pass).not.toBeNull();
  });

  it('"ask me": Plus asks come first with the same shape, a Plus asker gets 3 days, and a "Not now" stands a month for everyone', async () => {
    const { ay, t, f, circleId } = await setup();
    await ay.a.put('/circles/mine', { visitorPasses: 'ASK' }).expect(200);
    // Folake (Plus) asks first; Tolani (free) asks after, so newest-first alone would put Tolani on top.
    await f.a.post(`/circles/${circleId}/visit`).expect(200);
    await t.a.post(`/circles/${circleId}/visit`).expect(200);

    const mine = (await ay.a.get('/circles/mine').expect(200)).body.circle;
    expect(mine.visitRequests.map((v: { userId: string }) => v.userId)).toEqual([f.id, t.id]);
    // Nothing in the coordinator's view says who has Plus.
    expect(Object.keys(mine.visitRequests[0]).sort()).toEqual(Object.keys(mine.visitRequests[1]).sort());
    expect(JSON.stringify(mine)).not.toMatch(/plus/i);

    await ay.a.post(`/circles/mine/visit-requests/${mine.visitRequests[0].id}`, { approve: true }).expect(200);
    await ay.a.post(`/circles/mine/visit-requests/${mine.visitRequests[1].id}`, { approve: true }).expect(200);
    const fPass = (await f.a.get(`/circles/${circleId}/visit`).expect(200)).body.pass;
    const tPass = (await t.a.get(`/circles/${circleId}/visit`).expect(200)).body.pass;
    expect(hoursOf(fPass.expiresAt)).toBeGreaterThan(71.5);
    expect(hoursOf(tPass.expiresAt)).toBeLessThanOrEqual(24);
    expect(hoursOf(tPass.expiresAt)).toBeGreaterThan(23.5);

    // A "Not now" to a Plus member still reads as "asked" for the whole month, not just a week.
    await ctx.prisma.circlePass.deleteMany({ where: { seekerId: f.id } });
    await ctx.prisma.circleVisitRequest.deleteMany({ where: { seekerId: f.id } });
    await f.a.post(`/circles/${circleId}/visit`).expect(200);
    const req = await ctx.prisma.circleVisitRequest.findFirstOrThrow({ where: { seekerId: f.id } });
    await ay.a.post(`/circles/mine/visit-requests/${req.id}`, { approve: false }).expect(200);
    await ctx.prisma.circleVisitRequest.update({ where: { id: req.id }, data: { createdAt: new Date(Date.now() - 10 * DAY) } });
    expect((await f.a.get(`/circles/${circleId}/visit`).expect(200)).body).toMatchObject({ asked: true, pass: null, blocked: 'RECENT' });
  });

  it('pass asks from members: Plus first among the asks, nothing else moves or says why', async () => {
    const { ay, j, k, circleId } = await setup();
    await ay.a.put('/circles/mine', { membersBrowse: false }).expect(200);
    await givePlus(j);
    await j.a.post(`/circles/${circleId}/pass-ask`).expect(200);
    await k.a.post(`/circles/${circleId}/pass-ask`).expect(200);
    const members = (await ay.a.get('/circles/mine').expect(200)).body.circle.members as { userId: string; passAsked: boolean }[];
    const asks = members.filter((m) => m.passAsked).map((m) => m.userId);
    expect(asks[0]).toBe(j.id);
    expect(asks).toHaveLength(2);
    expect(JSON.stringify(members)).not.toMatch(/plus/i);
  });

  it('coordinator offers are unchanged: the days AY chose, Plus or not', async () => {
    const { ay, f, circleId } = await setup();
    await ay.a.post('/circles/mine/pass-offers', { circleId, friendId: f.id, days: 1 }).expect(200);
    const [o] = (await f.a.get('/circles/pass-offers').expect(200)).body;
    await f.a.post(`/circles/pass-offers/${o.id}/respond`, { accept: true }).expect(200);
    const pass = await ctx.prisma.circlePass.findFirstOrThrow({ where: { seekerId: f.id } });
    expect((pass.expiresAt.getTime() - pass.grantedAt.getTime()) / DAY).toBeCloseTo(1, 1);
  });
});
