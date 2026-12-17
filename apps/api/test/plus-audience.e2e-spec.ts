import { AudienceService } from '../src/plus/audience.service';
import { MatchingService } from '../src/matching/matching.service';
import { fakeJpeg } from './jpeg-fixtures';
import { api, createTestApp, H, onboard, resetDb, signInNamed, type TestContext } from './helpers';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 920 00${String(n).padStart(2, '0')}`,
  e164: `+23480392000${String(n).padStart(2, '0')}`,
  name,
});
const W = p(1, 'Ifeoma'); // the Plus member
const M = p(2, 'Chidi');
const M2 = p(3, 'Bayo');
const M3 = p(4, 'Kunle');
const AY = p(5, 'Adaeze'); // a married coordinator
const V = p(6, 'Segun'); // a visitor
const R1 = p(7, 'Ngozi'); // recommenders
const R2 = p(8, 'Femi');

type Api = ReturnType<typeof api>;
interface Who {
  cookie: string;
  a: Api;
  id: string;
}

/** Private Mode, trust filters and Travel Mode (ADR 0065 §2.3–2.5). */
describe('Plus: Private Mode, trust filters, Travel Mode', () => {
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

  async function single(who: Person, gender: 'WOMAN' | 'MAN', opts: { open?: boolean; area?: string; partnerStates?: string[] } = {}): Promise<Who> {
    const w = await person(who);
    await onboard(ctx, w.cookie);
    await w.a.patch('/participants/me/preferences', { partnerAreas: [], partnerStates: opts.partnerStates ?? [], dealBreakers: [] }).expect(200);
    await w.a.patch('/participants/me/basics', { gender, seekingGender: gender === 'WOMAN' ? 'MAN' : 'WOMAN', ...(opts.area ? { area: opts.area } : {}) }).expect(200);
    await ctx.http().put('/api/v1/participants/me/photos/0').set(H).set('Cookie', w.cookie).set('Content-Type', 'image/jpeg').send(fakeJpeg(1080, 1350)).expect(200);
    await w.a.post('/participants/me/activate').expect(200);
    if (opts.open !== false) await w.a.post('/matching/preferences', { action: 'OPT_IN' }).expect(200);
    return w;
  }

  const grantPlus = (who: Who) =>
    ctx.prisma.entitlement.create({
      data: { userId: who.id, source: 'STAFF', startsAt: new Date(Date.now() - 60_000), endsAt: new Date(Date.now() + 30 * 86_400_000), externalRef: `test:${who.id}` },
    });
  const endPlus = (who: Who) => ctx.prisma.entitlement.deleteMany({ where: { userId: who.id } });

  const cards = async (who: Who) =>
    ((await who.a.get('/discover').expect(200)).body as { cards: { userId: string; circleId: string | null }[] }).cards;
  const ids = async (who: Who) => (await cards(who)).map((c) => c.userId).sort();

  async function befriend(a: Who, b: Who) {
    const { code } = (await a.a.get('/friends/code').expect(200)).body;
    await b.a.post('/friends/requests', { code }).expect(200);
    const req = (await a.a.get('/friends/requests').expect(200)).body.find((x: { userId: string }) => x.userId === b.id);
    await a.a.post(`/friends/requests/${req.id}/respond`, { accept: true }).expect(204);
  }

  it('turning a setting on needs Plus; turning it off never does', async () => {
    const w = await single(W, 'WOMAN');
    for (const body of [{ privateMode: true }, { onlyVerifiedId: true }, { onlyRecommendedTwice: true }, { onlyVouchedInMyCircles: true }, { travel: { state: 'FCT', days: 3 } }]) {
      const res = await w.a.put('/plus/settings', body).expect(403);
      expect(res.body.code).toBe('PLUS_REQUIRED');
    }
    await w.a.put('/plus/settings', { privateMode: false, onlyVerifiedId: false, travel: null }).expect(200);

    await grantPlus(w);
    const on = (await w.a.put('/plus/settings', { privateMode: true, travel: { state: 'FCT', city: 'ABUJA_CENTRAL', days: 3 } }).expect(200)).body;
    expect(on).toMatchObject({ privateMode: true, travel: { state: 'FCT', city: 'ABUJA_CENTRAL', fromAbroad: false } });
    // A city must be in the state chosen; days 1–30.
    await w.a.put('/plus/settings', { travel: { state: 'LAGOS', city: 'ABUJA_CENTRAL', days: 3 } }).expect(422);
    await w.a.put('/plus/settings', { travel: { state: 'FCT', days: 31 } }).expect(400);

    // Plus lapses: switching off still works; an ended trip is cleared.
    await endPlus(w);
    expect((await w.a.put('/plus/settings', { privateMode: false, travel: null }).expect(200)).body).toMatchObject({ privateMode: false, travel: null });
    await ctx.prisma.plusSettings.update({ where: { userId: w.id }, data: { travelState: 'FCT', travelUntil: new Date(Date.now() - 1000) } });
    expect((await w.a.get('/plus/settings').expect(200)).body.travel).toBeNull();
    expect(await ctx.prisma.plusSettings.findUniqueOrThrow({ where: { userId: w.id } })).toMatchObject({ travelState: null, travelUntil: null });
  });

  it('Private Mode hides a member from open singles, but not from people they liked, and only while they have Plus', async () => {
    const w = await single(W, 'WOMAN');
    const m = await single(M, 'MAN');
    const m2 = await single(M2, 'MAN');
    expect(await ids(m)).toEqual([w.id]);

    await grantPlus(w);
    await w.a.put('/plus/settings', { privateMode: true }).expect(200);
    expect(await ids(m)).toEqual([]);
    expect(await ids(m2)).toEqual([]);
    // Unreachable by id too, with the same 404 as anyone who isn't a fit.
    await ctx.http().get(`/api/v1/people/${w.id}/photos/0`).set(H).set('Cookie', m.cookie).expect(404);
    await m.a.post(`/discover/${w.id}`, { action: 'INTERESTED' }).expect(404);
    // She still sees everyone.
    expect(await ids(w)).toEqual([m.id, m2.id].sort());

    // She says Interested to Chidi: he can reach her; Bayo still can't.
    await w.a.post(`/discover/${m.id}`, { action: 'INTERESTED' }).expect(200);
    const audience = ctx.app.get(AudienceService);
    expect([...(await audience.filter(ctx.prisma, m.id, [{ userId: w.id, circleId: null }]))]).toEqual([w.id]);
    expect([...(await audience.filter(ctx.prisma, m2.id, [{ userId: w.id, circleId: null }]))]).toEqual([]);
    const i = await ctx.prisma.interest.findFirstOrThrow({ where: { fromId: w.id, toId: m.id } });
    expect((await m.a.post(`/interests/${i.id}/respond`, { accept: true }).expect(200)).body.matched).toBe(true);

    // Plus ends: Private Mode stops applying (the switch is kept for when Plus returns).
    await endPlus(w);
    expect(await ids(m2)).toEqual([w.id]);
    expect((await w.a.get('/plus/settings').expect(200)).body.privateMode).toBe(true);
  });

  it('Private Mode: own-circle members still see her; visitors do not', async () => {
    const ay = await person(AY);
    await ay.a.put('/participants/me/relationship-status', { status: 'MARRIED' }).expect(200);
    const w = await single(W, 'WOMAN', { open: false });
    const m = await single(M, 'MAN', { open: false });
    const v = await single(V, 'MAN', { open: false });
    for (const f of [w, m]) await befriend(ay, f);
    const circle = (await ay.a.put('/circles/mine', { members: [w, m].map((f) => ({ userId: f.id, vouch: 'KNOWN_PERSONALLY' })) }).expect(200)).body.circle;
    for (const f of [w, m]) await f.a.post(`/circles/${circle.id}/invite/accept`).expect(200);
    await w.a.patch(`/circles/${circle.id}/membership`, { showInCircle: true, showToVisitors: true }).expect(200);
    await ctx.prisma.circlePass.create({ data: { circleId: circle.id, seekerId: v.id, visitor: true, expiresAt: new Date(Date.now() + 86_400_000) } });

    expect((await cards(m)).map((c) => c.userId)).toEqual([w.id]);
    expect((await cards(v)).map((c) => c.userId)).toEqual([w.id]);

    await grantPlus(w);
    await w.a.put('/plus/settings', { privateMode: true }).expect(200);
    expect(await cards(m)).toEqual([expect.objectContaining({ userId: w.id, circleId: circle.id })]);
    expect(await cards(v)).toEqual([]);
  });

  it('trust filters remove the right people, without saying who vouched, and only with Plus', async () => {
    const w = await single(W, 'WOMAN');
    const verified = await single(M, 'MAN');
    const twice = await single(M2, 'MAN');
    const vouched = await single(M3, 'MAN');
    const ay = await person(AY);
    const r1 = await person(R1);
    const r2 = await person(R2);
    // Bayo: two accepted recommendations from different people. Kunle: one, from Adaeze.
    for (const [participantId, recommenderId] of [[twice.id, r1.id], [twice.id, r2.id], [vouched.id, ay.id]] as const) {
      await ctx.prisma.recommendation.create({ data: { participantId, recommenderId, relationship: 'FRIEND', status: 'ACCEPTED', respondedAt: new Date() } });
    }
    // Chidi: a verified ID.
    await ctx.prisma.verificationRecord.create({
      data: { userId: verified.id, provider: 'MOCK', providerRef: `test-${verified.id}`, status: 'VERIFIED', completedAt: new Date(), expiresAt: new Date(Date.now() + 365 * 86_400_000) },
    });
    // Ifeoma is in Adaeze's circle (Adaeze coordinates it); Ngozi, who recommended Bayo, is in none of hers.
    const c = await ctx.prisma.circle.create({ data: { ownerId: ay.id } });
    await ctx.prisma.circleMember.create({ data: { circleId: c.id, userId: w.id, status: 'ACTIVE', joinedAt: new Date() } });

    const all = [verified.id, twice.id, vouched.id].sort();
    expect(await ids(w)).toEqual(all);
    await grantPlus(w);
    await w.a.put('/plus/settings', { onlyVerifiedId: true }).expect(200);
    expect(await ids(w)).toEqual([verified.id]);
    await w.a.put('/plus/settings', { onlyVerifiedId: false, onlyRecommendedTwice: true }).expect(200);
    expect(await ids(w)).toEqual([twice.id]);
    await w.a.put('/plus/settings', { onlyRecommendedTwice: false, onlyVouchedInMyCircles: true }).expect(200);
    const shown = await cards(w);
    expect(shown.map((x) => x.userId)).toEqual([vouched.id]);
    expect(JSON.stringify(shown)).not.toContain(ay.id);
    expect(JSON.stringify(shown)).not.toContain(c.id);
    // Filters combine.
    await w.a.put('/plus/settings', { onlyVerifiedId: true }).expect(200);
    expect(await ids(w)).toEqual([]);

    // Without Plus the filters are kept but don't apply.
    await endPlus(w);
    expect(await ids(w)).toEqual(all);
  });

  it('Travel Mode: a Lagos member meets Abuja singles both ways, under their location preferences', async () => {
    const w = await single(W, 'WOMAN'); // Lagos (Yaba), open to anywhere
    const abujaOnly = await single(M, 'MAN', { area: 'ABUJA_CENTRAL', partnerStates: ['FCT'] });
    const wantsLagos = await single(M2, 'MAN', { area: 'ABUJA_GWARINPA_KUBWA', partnerStates: ['LAGOS'] });
    const lagosMan = await single(M3, 'MAN', { partnerStates: ['LAGOS'] });

    // At home: Chidi only wants someone in the FCT, so neither sees the other.
    expect(await ids(w)).toEqual([wantsLagos.id, lagosMan.id].sort());
    expect(await ids(abujaOnly)).toEqual([]);

    await grantPlus(w);
    await w.a.put('/plus/settings', { travel: { state: 'FCT', city: 'ABUJA_CENTRAL', days: 5 } }).expect(200);
    // In Abuja: Chidi fits both ways; Bayo and Kunle want someone in Lagos, so they drop out.
    expect(await ids(w)).toEqual([abujaOnly.id]);
    expect(await ids(abujaOnly)).toEqual([w.id]);
    expect(await ids(wantsLagos)).toEqual([]);
    expect(await ids(lagosMan)).toEqual([]);
    expect(await ctx.app.get(MatchingService).openPair(ctx.prisma, abujaOnly.id, w.id)).toBe(true);

    // They can meet: Interested, then a yes from the other side.
    await w.a.post(`/discover/${abujaOnly.id}`, { action: 'INTERESTED' }).expect(200);
    const i = await ctx.prisma.interest.findFirstOrThrow({ where: { fromId: w.id, toId: abujaOnly.id } });
    expect((await abujaOnly.a.post(`/interests/${i.id}/respond`, { accept: true }).expect(200)).body.matched).toBe(true);

    // Plus lapses: home again.
    await endPlus(w);
    expect(await ids(lagosMan)).toEqual([w.id]);
    expect(await ids(wantsLagos)).toEqual([w.id]);
  });

  it('Travel Mode: the destination counts even when their own preference is home only', async () => {
    const w = await single(W, 'WOMAN', { partnerStates: ['LAGOS'] }); // "Lagos only" at home
    const abuja = await single(M, 'MAN', { area: 'ABUJA_CENTRAL' });
    expect(await ids(w)).toEqual([]);
    await grantPlus(w);
    await w.a.put('/plus/settings', { travel: { state: 'FCT', days: 5 } }).expect(200);
    expect(await ids(w)).toEqual([abuja.id]);
    expect(await ids(abuja)).toEqual([w.id]);
  });
});
