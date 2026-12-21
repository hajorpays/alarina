import { fakeJpeg } from './jpeg-fixtures';
import { api, createTestApp, H, onboard, resetDb, signInNamed, type TestContext } from './helpers';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 942 00${String(n).padStart(2, '0')}`,
  e164: `+23480394200${String(n).padStart(2, '0')}`,
  name,
});

type Api = ReturnType<typeof api>;
interface Who {
  cookie: string;
  a: Api;
  id: string;
}

/**
 * Limits must hold when requests arrive at the same moment (pen-test item: race conditions).
 * Each case fires requests in parallel and checks the limit is never passed.
 */
describe('Limits hold under parallel requests', () => {
  let ctx: TestContext;
  jest.setTimeout(180_000);

  beforeAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = 'WOMAN:MAN,MAN:WOMAN';
    process.env.REQUIRE_ID_VERIFICATION = 'false';
    process.env.REQUIRE_PHOTO = 'true';
    process.env.PLATFORM_PROPOSALS = 'false';
    process.env.INTERESTS_PER_DAY = '2';
    ctx = await createTestApp();
  });
  afterAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = '';
    process.env.REQUIRE_ID_VERIFICATION = 'true';
    process.env.REQUIRE_PHOTO = 'false';
    process.env.PLATFORM_PROPOSALS = 'true';
    delete process.env.INTERESTS_PER_DAY;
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

  it('the daily "Interested" cap holds when several are sent at once', async () => {
    const coordinator = await person(p(1, 'Ayo'));
    await coordinator.a.put('/participants/me/relationship-status', { status: 'MARRIED' }).expect(200);
    const tola = await single(p(2, 'Tolani'), 'WOMAN');
    const men = [];
    for (const [i, name] of ['John', 'Kunle', 'Musa', 'Tunde'].entries()) men.push(await single(p(3 + i, name), 'MAN'));
    for (const f of [tola, ...men]) await befriend(coordinator, f);
    const circle = (
      await coordinator.a
        .put('/circles/mine', { members: [tola, ...men].map((f) => ({ userId: f.id, vouch: 'KNOWN_PERSONALLY' })) })
        .expect(200)
    ).body.circle as { id: string };
    for (const f of [tola, ...men]) await f.a.post(`/circles/${circle.id}/invite/accept`).expect(200);

    const results = await Promise.all(
      men.map((m) => tola.a.post(`/discover/${m.id}`, { circleId: circle.id, action: 'INTERESTED' })),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 200, 409, 409]);
    expect(results.filter((r) => r.status === 409).every((r) => r.body.code === 'DAILY_LIMIT')).toBe(true);
    expect(await ctx.prisma.interest.count({ where: { fromId: tola.id, status: { not: 'PASSED' } } })).toBe(2);
  });

  it('extra Interested from bringing a friend (ADR 0071) is spent after the day\'s own, one each, never below zero', async () => {
    const coordinator = await person(p(1, 'Ayo'));
    await coordinator.a.put('/participants/me/relationship-status', { status: 'MARRIED' }).expect(200);
    const tola = await single(p(2, 'Tolani'), 'WOMAN');
    const men = [];
    for (const [i, name] of ['John', 'Kunle', 'Musa', 'Tunde'].entries()) men.push(await single(p(3 + i, name), 'MAN'));
    for (const f of [tola, ...men]) await befriend(coordinator, f);
    const circle = (
      await coordinator.a
        .put('/circles/mine', { members: [tola, ...men].map((f) => ({ userId: f.id, vouch: 'KNOWN_PERSONALLY' })) })
        .expect(200)
    ).body.circle as { id: string };
    for (const f of [tola, ...men]) await f.a.post(`/circles/${circle.id}/invite/accept`).expect(200);
    await ctx.prisma.user.update({ where: { id: tola.id }, data: { bonusInterests: 1 } });
    expect((await tola.a.get('/discover').expect(200)).body.interestsLeft).toBe(3);

    const results = await Promise.all(
      men.map((m) => tola.a.post(`/discover/${m.id}`, { circleId: circle.id, action: 'INTERESTED' })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 200, 200, 409]);
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: tola.id } })).bonusInterests).toBe(0);
  });
});
