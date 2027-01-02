import { MatchingService } from '../src/matching/matching.service';
import { LaunchService } from '../src/operations/launch.service';
import { api, createTestApp, H, onboard, resetDb, signInNamed, type TestContext } from './helpers';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 914 00${String(n).padStart(2, '0')}`,
  e164: `+23480391400${String(n).padStart(2, '0')}`,
  name,
});
const R = p(1, 'Ronke'); // runs a circle
const W = p(2, 'Funke');
const M = p(3, 'Emeka'); // in Ronke's circle
const X = p(4, 'Tayo'); // knows nobody here
const O = p(5, 'Ngozi'); // operations
const S = p(6, 'Sade'); // support

type Api = ReturnType<typeof api>;
interface Who {
  cookie: string;
  a: Api;
  id: string;
}

/** Founding Circles (ADR 0083): circles work as always, the open pool is closed for everyone. */
describe('Founding Circles', () => {
  let ctx: TestContext;
  let launch: LaunchService;
  const before = { ...process.env };

  beforeAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = 'WOMAN:MAN,MAN:WOMAN';
    process.env.REQUIRE_ID_VERIFICATION = 'false';
    process.env.PLATFORM_PROPOSALS = 'true';
    ctx = await createTestApp();
    launch = ctx.app.get(LaunchService);
  });
  afterAll(async () => {
    for (const k of ['MATCHING_ALLOWED_PAIRINGS', 'REQUIRE_ID_VERIFICATION', 'PLATFORM_PROPOSALS']) process.env[k] = before[k] ?? '';
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
    launch.clearCache();
  });

  async function person(who: Person): Promise<Who> {
    const cookie = await signInNamed(ctx, who.phone, who.e164, who.name);
    const id = (await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: who.name } })).id;
    return { cookie, a: api(ctx, cookie), id };
  }
  async function staff(who: Person, role: string): Promise<Who> {
    const w = await person(who);
    await ctx.prisma.userRole.create({ data: { userId: w.id, role: role as never } });
    return w;
  }
  async function single(who: Person, gender: 'WOMAN' | 'MAN'): Promise<Who> {
    const w = await person(who);
    await onboard(ctx, w.cookie);
    await w.a.patch('/participants/me/preferences', { partnerAreas: [], dealBreakers: [] }).expect(200);
    await w.a.patch('/participants/me/basics', { gender, seekingGender: gender === 'WOMAN' ? 'MAN' : 'WOMAN' }).expect(200);
    await w.a.post('/participants/me/activate').expect(200);
    await w.a.post('/matching/preferences', { action: 'OPT_IN' }).expect(200);
    return w;
  }
  /** Funke and Emeka in Ronke's circle; Tayo open and unconnected. */
  async function world() {
    const r = await person(R);
    const w = await single(W, 'WOMAN');
    const m = await single(M, 'MAN');
    const x = await single(X, 'MAN');
    const circle = await ctx.prisma.circle.create({ data: { ownerId: r.id, name: 'Sunday Table', membersBrowse: true } });
    for (const u of [w, m]) {
      await ctx.prisma.circleMember.create({
        data: { circleId: circle.id, userId: u.id, status: 'ACTIVE', vouch: 'KNOWN_PERSONALLY', showInCircle: true, joinedAt: new Date() },
      });
    }
    return { r, w, m, x, circleId: circle.id };
  }
  const discover = async (who: Who) =>
    (await who.a.get('/discover').expect(200)).body as { open: boolean; founding?: boolean; cards: { userId: string; circleId: string | null }[] };
  const ids = async (who: Who) => (await discover(who)).cards.map((c) => c.userId).sort();
  const photo = (viewer: Who, subject: Who) => ctx.http().get(`/api/v1/people/${subject.id}/photos/0`).set(H).set('Cookie', viewer.cookie);

  it('closes the open pool on the server and leaves circles alone, until the team opens', async () => {
    const s = await world();
    const o = await staff(O, 'OPERATIONS_ADMIN');
    expect(await ids(s.w)).toEqual([s.m.id, s.x.id].sort());
    expect((await s.w.a.get('/launch').expect(200)).body).toEqual({ founding: false, peopleIn: null });

    await o.a.put('/admin/launch', { founding: true }).expect(200);
    expect(await discover(s.w)).toMatchObject({ founding: true, open: false });
    // Her own circle is as it was; the stranger is gone, both ways, photos and actions included.
    expect(await ids(s.w)).toEqual([s.m.id]);
    expect(await ids(s.x)).toEqual([]);
    await photo(s.w, s.m).expect(200);
    await photo(s.w, s.x).expect(404);
    await photo(s.x, s.w).expect(404);
    await s.x.a.post(`/discover/${s.w.id}`, { action: 'INTERESTED' }).expect(404);
    await s.w.a.post(`/discover/${s.m.id}`, { circleId: s.circleId, action: 'INTERESTED' }).expect(200);
    // No suggestions across networks either.
    expect(await ctx.app.get(MatchingService).tick()).toMatchObject({ ran: false, proposed: 0 });
    // Their choice to be open is kept for opening day.
    expect((await s.x.a.get('/participants/me').expect(200)).body.pool.status).toBe('OPTED_IN');

    await o.a.put('/admin/launch', { founding: false }).expect(200);
    expect(await discover(s.x)).toMatchObject({ founding: false, open: true });
    expect(await ids(s.x)).toEqual([s.w.id]);
    const log = await ctx.prisma.auditLog.findMany({ where: { actorUserId: o.id, action: { startsWith: 'launch.' } }, orderBy: { createdAt: 'asc' } });
    expect(log.map((l) => l.action)).toEqual(['launch.founding_started', 'launch.opened']);
  });

  it('someone who already liked you can still be answered', async () => {
    const s = await world();
    await s.x.a.post(`/discover/${s.w.id}`, { action: 'INTERESTED' }).expect(200);
    await launch.set(s.r.id, true);
    expect((await s.w.a.post(`/discover/${s.x.id}`, { action: 'INTERESTED' }).expect(200)).body.matched).toBe(true);
  });

  it('the App Store review world always has the full app', async () => {
    const s = await world();
    await ctx.prisma.user.updateMany({ where: { id: { in: [s.w.id, s.x.id] } }, data: { reviewDemo: true } });
    await launch.set(s.r.id, true);
    expect((await s.x.a.get('/launch').expect(200)).body).toEqual({ founding: false, peopleIn: null });
    expect(await discover(s.x)).toMatchObject({ founding: false, open: true });
    expect(await ids(s.x)).toEqual([s.w.id]);
  });

  it('shows no head count while it is small, then a rounded one', async () => {
    const s = await world();
    await launch.set(s.r.id, true);
    expect((await s.w.a.get('/launch').expect(200)).body).toEqual({ founding: true, peopleIn: null });
    await ctx.prisma.user.createMany({ data: Array.from({ length: 20 }, (_, i) => ({ preferredName: `Guest ${i}`, phoneHash: `guest-${i}` })) });
    // Not people who joined: a profile a friend set up, and a review account.
    await ctx.prisma.user.createMany({ data: Array.from({ length: 10 }, (_, i) => ({ phoneHash: `other-${i}`, ...(i % 2 ? { hostedAt: new Date() } : { reviewDemo: true }) })) });
    launch.clearCache();
    await launch.founding();
    expect((await s.w.a.get('/launch').expect(200)).body).toEqual({ founding: true, peopleIn: 20 });
  });

  it('the launch page is for operations staff, counts only, and hides small groups', async () => {
    const s = await world();
    const support = await staff(S, 'SUPPORT_AGENT');
    await s.w.a.get('/admin/launch').expect(403);
    await support.a.get('/admin/launch').expect(403);
    await support.a.put('/admin/launch', { founding: true }).expect(403);

    const o = await staff(O, 'OPERATIONS_ADMIN');
    await o.a.put('/admin/launch', {}).expect(400);
    const v = (await o.a.get('/admin/launch').expect(200)).body;
    // Tayo isn't vouched for, so he isn't counted.
    expect(v).toMatchObject({ founding: false, vouchedSingles: 2, openOnDay: 2, circles: { total: 1, atGoal: 0 } });
    expect(v.byGender).toMatchObject({ suppressed: true, cells: [{ key: 'WOMAN', count: null }, { key: 'MAN', count: null }] });
    expect(v.goals.map((g: { value: number | null; met: boolean }) => [g.value, g.met])).toEqual([[null, false], [null, false], [null, false]]);
    expect(v.circles.short).toEqual([expect.objectContaining({ id: s.circleId, name: 'Sunday Table', members: 2 })]);
    const flat = JSON.stringify(v);
    for (const w of [s.r, s.w, s.m, s.x]) expect(flat).not.toContain(w.id);
    expect(flat).not.toMatch(/Ronke|Funke|Emeka|Tayo/);

    // Changing it needs a fresh sign-in.
    await ctx.prisma.session.updateMany({ where: { userId: o.id }, data: { createdAt: new Date(Date.now() - 3 * 3_600_000) } });
    expect((await o.a.put('/admin/launch', { founding: true }).expect(403)).body.code).toBe('REAUTH_REQUIRED');
    expect(await launch.founding()).toBe(false);
  });
});
