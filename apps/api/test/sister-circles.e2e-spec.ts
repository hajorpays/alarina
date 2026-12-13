import { fakeJpeg } from './jpeg-fixtures';
import { api, createTestApp, H, onboard, resetDb, signInNamed, type TestContext } from './helpers';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 962 00${String(n).padStart(2, '0')}`,
  e164: `+23480396200${String(n).padStart(2, '0')}`,
  name,
});
const AY = p(1, 'Ayo'); // coordinator (married)
const BA = p(2, 'Bayo'); // coordinator (married), Ayo's friend
const CH = p(3, 'Chidi'); // coordinator (married), nobody's friend here
const W = p(4, 'Wuraola'); // in Ayo's circle
const M = p(5, 'Musa'); // in Ayo's circle
const K = p(6, 'Kemi'); // in Bayo's circle
const F = p(7, 'Femi'); // in Bayo's circle
const T = p(8, 'Tolu'); // in Chidi's circle
const D = p(9, 'Dapo'); // in Chidi's circle

type Api = ReturnType<typeof api>;
interface Who {
  cookie: string;
  a: Api;
  id: string;
}
interface DiscoverPass {
  kind: string;
  circleId: string;
}

/** Sister circles (ADR 0061): two friends' circles browse each other for a week. */
describe('Sister circles', () => {
  let ctx: TestContext;
  jest.setTimeout(240_000);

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
  async function coordinator(who: Person): Promise<Who> {
    const c = await person(who);
    await c.a.put('/participants/me/relationship-status', { status: 'MARRIED' }).expect(200);
    return c;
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
  /** A circle with two singles who joined and chose to be shown to visitors. */
  async function circleOf(owner: Who, members: Who[]): Promise<string> {
    for (const f of members) await befriend(owner, f);
    const circle = (await owner.a.put('/circles/mine', { members: members.map((f) => ({ userId: f.id, vouch: 'KNOWN_PERSONALLY' })) }).expect(200)).body.circle;
    for (const f of members) {
      await f.a.post(`/circles/${circle.id}/invite/accept`).expect(200);
      await f.a.patch(`/circles/${circle.id}/membership`, { showInCircle: true, showToVisitors: true }).expect(200);
    }
    return circle.id as string;
  }
  async function setup() {
    const [ay, ba, ch] = [await coordinator(AY), await coordinator(BA), await coordinator(CH)];
    const [w, m, k, f, t, d] = [
      await single(W, 'WOMAN'),
      await single(M, 'MAN'),
      await single(K, 'WOMAN'),
      await single(F, 'MAN'),
      await single(T, 'WOMAN'),
      await single(D, 'MAN'),
    ];
    const a = await circleOf(ay, [w, m]);
    const b = await circleOf(ba, [k, f]);
    const c = await circleOf(ch, [t, d]);
    await befriend(ay, ba);
    return { ay, ba, ch, w, m, k, f, t, d, a, b, c };
  }
  const mine = async (who: Who, circleId: string) => (await who.a.get(`/circles/mine?circle=${circleId}`).expect(200)).body.circle as { sister: { id: string; status: string } | null };
  const discover = async (who: Who) => (await who.a.get('/discover').expect(200)).body as { passes: DiscoverPass[]; cards: { userId: string; circleId: string }[] };
  const sisterPass = (d: { passes: DiscoverPass[] }, circleId: string) => d.passes.find((x) => x.circleId === circleId && x.kind === 'SISTER');
  async function link(s: Awaited<ReturnType<typeof setup>>) {
    const asked = (await s.ay.a.post('/circles/mine/sister', { circleId: s.a, sisterCircleId: s.b }).expect(200)).body;
    await s.ba.a.post(`/circles/mine/sister/${asked.sister.id}/respond`, { accept: true }).expect(200);
    return asked.sister.id as string;
  }

  it('starts only when the friend says yes, then each circle browses the other for a week', async () => {
    const s = await setup();
    const options = (await s.ay.a.get(`/circles/mine/sister-options?circle=${s.a}`).expect(200)).body;
    // A friend's open circle; never a stranger's.
    expect(options.map((o: { circleId: string }) => o.circleId)).toEqual([s.b]);

    const asked = (await s.ay.a.post('/circles/mine/sister', { circleId: s.a, sisterCircleId: s.b }).expect(200)).body;
    expect(asked.sister).toMatchObject({ status: 'WAITING', circleId: s.b });
    expect((await mine(s.ba, s.b)).sister).toMatchObject({ status: 'INCOMING', circleId: s.a, id: asked.sister.id });
    // Nothing opens before the yes.
    expect(sisterPass(await discover(s.m), s.b)).toBeUndefined();

    const started = (await s.ba.a.post(`/circles/mine/sister/${asked.sister.id}/respond`, { accept: true }).expect(200)).body;
    expect(started.sister).toMatchObject({ status: 'ACTIVE', circleId: s.a });
    const days = (new Date(started.sister.expiresAt).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThanOrEqual(7);

    // Musa (Ayo's circle) sees Kemi (Bayo's) and the other way round; opposite gender only.
    const forM = await discover(s.m);
    expect(sisterPass(forM, s.b)).toBeTruthy();
    expect(forM.cards.filter((c) => c.circleId === s.b).map((c) => c.userId)).toEqual([s.k.id]);
    const forK = await discover(s.k);
    expect(forK.cards.filter((c) => c.circleId === s.a).map((c) => c.userId)).toEqual([s.m.id]);
    // Members are told what's on.
    const ms = (await s.m.a.get('/circles/memberships').expect(200)).body.find((x: { circleId: string }) => x.circleId === s.a);
    expect(ms).toMatchObject({ inSisterCircles: true, sister: { circleName: expect.any(String), ownerName: 'Bayo' } });
    // "Interested" works through the sister circle.
    await s.m.a.post(`/discover/${s.k.id}`, { circleId: s.b, action: 'INTERESTED' }).expect(200);
    // Chidi's circle is no sister: nobody there is reachable.
    await s.m.a.post(`/discover/${s.t.id}`, { circleId: s.c, action: 'INTERESTED' }).expect(404);
  });

  it('shows only members shown to visitors, and a member can step out', async () => {
    const s = await setup();
    await link(s);
    await s.k.a.patch(`/circles/${s.b}/membership`, { showToVisitors: false }).expect(200);
    expect((await discover(s.m)).cards.some((c) => c.userId === s.k.id)).toBe(false);
    await s.m.a.post(`/discover/${s.k.id}`, { circleId: s.b, action: 'INTERESTED' }).expect(404);
    await s.k.a.patch(`/circles/${s.b}/membership`, { showToVisitors: true }).expect(200);

    // Stepping out: neither browses the sister circle nor is shown to it.
    await s.m.a.patch(`/circles/${s.a}/membership`, { inSisterCircles: false }).expect(200);
    expect(sisterPass(await discover(s.m), s.b)).toBeUndefined();
    expect((await discover(s.k)).cards.some((c) => c.userId === s.m.id)).toBe(false);
    await s.k.a.post(`/discover/${s.m.id}`, { circleId: s.a, action: 'INTERESTED' }).expect(404);
    // Musa is still in his own circle as before.
    expect((await s.m.a.get('/circles/memberships').expect(200)).body.find((x: { circleId: string }) => x.circleId === s.a)).toMatchObject({
      status: 'ACTIVE',
      inSisterCircles: false,
    });
  });

  it('one sister circle at a time, friends only, and a "Not now" is never shown', async () => {
    const s = await setup();
    // Not friends: Chidi's circle can't be asked, and looks like it isn't there.
    await s.ay.a.post('/circles/mine/sister', { circleId: s.a, sisterCircleId: s.c }).expect(404);
    await s.ch.a.post('/circles/mine/sister', { circleId: s.c, sisterCircleId: s.a }).expect(404);

    // "Not now": Bayo sees nothing more; Ayo keeps seeing "Waiting".
    const asked = (await s.ay.a.post('/circles/mine/sister', { circleId: s.a, sisterCircleId: s.b }).expect(200)).body;
    expect((await s.ba.a.post(`/circles/mine/sister/${asked.sister.id}/respond`, { accept: false }).expect(200)).body.sister).toBeNull();
    expect((await mine(s.ay, s.a)).sister).toMatchObject({ status: 'WAITING' });
    await s.ay.a.del(`/circles/mine/sister/${asked.sister.id}`).expect(200);
    expect((await mine(s.ay, s.a)).sister).toBeNull();

    // Once linked, neither circle can take another.
    const id = await link(s);
    await befriend(s.ay, s.ch);
    await befriend(s.ba, s.ch);
    expect((await s.ch.a.get(`/circles/mine/sister-options?circle=${s.c}`).expect(200)).body).toEqual([]);
    expect((await s.ay.a.post('/circles/mine/sister', { circleId: s.a, sisterCircleId: s.c }).expect(409)).body.code).toBe('SISTER_BUSY');
    expect((await s.ch.a.post('/circles/mine/sister', { circleId: s.c, sisterCircleId: s.b }).expect(409)).body.code).toBe('SISTER_BUSY');
    // Someone else's link can't be answered or ended.
    await s.ch.a.del(`/circles/mine/sister/${id}`).expect(404);

    // Either coordinator can end it, and browsing stops at once.
    await s.ba.a.del(`/circles/mine/sister/${id}`).expect(200);
    expect(sisterPass(await discover(s.m), s.b)).toBeUndefined();
    expect((await mine(s.ay, s.a)).sister).toBeNull();
  });

  it('stops when a circle drops below two singles', async () => {
    const s = await setup();
    await link(s);
    expect(sisterPass(await discover(s.w), s.b)).toBeTruthy();
    await s.f.a.post(`/circles/${s.b}/leave`).expect(200);
    expect(sisterPass(await discover(s.w), s.b)).toBeUndefined();
    expect((await s.w.a.get('/circles/memberships').expect(200)).body.find((x: { circleId: string }) => x.circleId === s.a).sister).toBeNull();
  });
});
