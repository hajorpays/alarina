import { fakeJpeg } from './jpeg-fixtures';
import { api, createTestApp, H, onboard, resetDb, signInNamed, type TestContext } from './helpers';

// All people and numbers are fictional.
type Api = ReturnType<typeof api>;
interface Who {
  cookie: string;
  a: Api;
  id: string;
}
const BOTH = ['SINGLE', 'SERIOUS'];
const ALL = ['SINGLE', 'SERIOUS', 'KNOWS_WORK', 'WOULD_INTRODUCE'];

/** What people do, and what a vouch says (ADR 0084). */
describe('Work on profiles and vouches that say something (ADR 0084)', () => {
  let ctx: TestContext;
  let n = 0;
  jest.setTimeout(180_000);

  beforeAll(async () => {
    process.env.VOUCHED_LAUNCH = 'true';
    delete process.env.REQUIRE_ID_VERIFICATION;
    process.env.MATCHING_ALLOWED_PAIRINGS = 'WOMAN:MAN,MAN:WOMAN';
    process.env.REQUIRE_PHOTO = 'true';
    process.env.PLATFORM_PROPOSALS = 'false';
    ctx = await createTestApp();
  });
  afterAll(async () => {
    process.env.VOUCHED_LAUNCH = 'false';
    process.env.REQUIRE_ID_VERIFICATION = 'true';
    process.env.MATCHING_ALLOWED_PAIRINGS = '';
    process.env.REQUIRE_PHOTO = 'false';
    process.env.PLATFORM_PROPOSALS = 'true';
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
  });

  async function person(name: string): Promise<Who> {
    const s = String(++n).padStart(2, '0');
    const cookie = await signInNamed(ctx, `0803 984 00${s}`, `+23480398400${s}`, name);
    const id = (await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: name } })).id;
    return { cookie, a: api(ctx, cookie), id };
  }
  async function single(name: string, gender: 'WOMAN' | 'MAN'): Promise<Who> {
    const w = await person(name);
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
  async function recommender(name: string, friends: Who[]): Promise<Who> {
    const r = await person(name);
    await ctx.prisma.recommenderApproval.create({ data: { userId: r.id, status: 'APPROVED', aboutEncrypted: '', decidedAt: new Date() } });
    for (const f of friends) await befriend(r, f);
    return r;
  }
  const open = (w: Who) => w.a.post('/matching/preferences', { action: 'OPT_IN' }).expect(200);
  const card = async (viewer: Who, of: Who, circle?: string) =>
    (await viewer.a.get(`/discover${circle ? `?circle=${circle}` : ''}`).expect(200)).body.cards.find((c: { userId: string }) => c.userId === of.id);

  it('work: saved in your own words, shown as one line, cleared when you step out, and never required of older apps', async () => {
    const m = await single('Musa', 'MAN'); // set up without it, as an older app does
    expect((await m.a.get('/participants/me').expect(200)).body).toMatchObject({ status: 'ACTIVE', work: null, missing: [] });

    await m.a.patch('/participants/me/basics', { workStatus: 'EMPLOYED' }).expect(422);
    await m.a.patch('/participants/me/basics', { workTitle: 'Nurse' }).expect(422);
    await m.a.patch('/participants/me/basics', { workStatus: 'RICH', workTitle: 'Nurse' }).expect(400);
    for (const bad of ['Call 08031234567', 'me@shop.ng', 'www.shop.com']) await m.a.patch('/participants/me/basics', { workStatus: 'EMPLOYED', workTitle: bad }).expect(422);
    const saved = await m.a.patch('/participants/me/basics', { workStatus: 'BUSINESS_OWNER', workTitle: '  Catering ' }).expect(200);
    expect(saved.body.work).toEqual({ status: 'BUSINESS_OWNER', title: 'Catering' });
    // Anything left over is dropped when it no longer applies.
    expect((await m.a.patch('/participants/me/basics', { workStatus: 'BETWEEN_JOBS', workTitle: 'Catering' }).expect(200)).body.work).toEqual({ status: 'BETWEEN_JOBS', title: null });

    // The audit log says that it changed, never what to.
    await m.a.patch('/participants/me/basics', { workStatus: 'EMPLOYED', workTitle: 'Zookeeper' }).expect(200);
    expect(JSON.stringify(await ctx.prisma.auditLog.findMany({ where: { actorUserId: m.id }, select: { action: true, metadata: true } }))).not.toMatch(/Zookeeper/);

    await m.a.put('/participants/me/relationship-status', { status: 'MARRIED' }).expect(200);
    expect(await ctx.prisma.participantProfile.findUnique({ where: { userId: m.id } })).toMatchObject({ workStatus: null, workTitle: null });
  });

  it('a recommendation: seen by the person first, on their card only after their yes, never with a name', async () => {
    const m = await single('Musa', 'MAN');
    const w = await single('Wura', 'WOMAN');
    const r = await recommender('Ronke', [m, w]);
    await m.a.patch('/participants/me/basics', { workStatus: 'EMPLOYED', workTitle: 'Nurse' }).expect(200);

    const body = { friendId: m.id, relationship: 'FRIEND' };
    await r.a.post('/recommendations/friend', { ...body, confirms: ['SINGLE', 'KNOWS_WORK'] }).expect(422);
    await r.a.post('/recommendations/friend', { ...body, confirms: [...BOTH, 'RICH'] }).expect(400);
    await r.a.post('/recommendations/friend', { ...body, confirms: ALL }).expect(201);
    await r.a.post('/recommendations/friend', { friendId: w.id, relationship: 'FRIEND' }).expect(201); // an older app says nothing

    const [rec] = (await m.a.get('/recommendations/me').expect(200)).body;
    expect(rec).toMatchObject({ status: 'PENDING', confirms: ALL });
    expect((await m.a.get('/participants/me').expect(200)).body.vouchConfirms).toEqual([]);
    await m.a.post(`/recommendations/${rec.id}/accept`, { shareNote: false }).expect(200);
    const [wr] = (await w.a.get('/recommendations/me').expect(200)).body;
    expect(wr.confirms).toEqual([]);
    await w.a.post(`/recommendations/${wr.id}/accept`, { shareNote: false }).expect(200);
    await open(m);
    await open(w);

    const seen = await card(w, m);
    expect(seen).toMatchObject({ work: 'Nurse', confirms: ALL });
    expect(JSON.stringify(seen)).not.toMatch(/Ronke/);
    expect((await card(m, w)).confirms).toEqual([]);
    expect((await m.a.get('/participants/me').expect(200)).body.vouchConfirms).toEqual(ALL);

    // Kept out of the preview: kept off the card.
    await m.a.patch('/privacy/disclosure-permissions', { RECOMMENDATIONS: 'HIDDEN' }).expect(200);
    expect((await card(w, m)).confirms).toEqual([]);
    await m.a.patch('/privacy/disclosure-permissions', { RECOMMENDATIONS: 'PREVIEW' }).expect(200);

    // Removed by the person: gone from the card and from our records.
    await m.a.post(`/recommendations/${rec.id}/decline`).expect(200);
    expect((await ctx.prisma.recommendation.findUniqueOrThrow({ where: { id: rec.id } })).confirms).toEqual([]);
  });

  it('a recommendation the author withdraws takes its ticks with it', async () => {
    const m = await single('Musa', 'MAN');
    const r = await recommender('Ronke', [m]);
    const given = (await r.a.post('/recommendations/friend', { friendId: m.id, relationship: 'FRIEND', confirms: BOTH }).expect(201)).body;
    await r.a.post(`/recommendations/${given.id}/revoke`).expect(200);
    expect((await ctx.prisma.recommendation.findUniqueOrThrow({ where: { id: given.id } })).confirms).toEqual([]);
  });

  it('a circle: in the invite before the yes, on the card in that circle after it, and deleted on a no or on leaving', async () => {
    const m = await single('Musa', 'MAN');
    const w = await single('Wura', 'WOMAN');
    const k = await single('Kunle', 'MAN');
    const r = await recommender('Ronke', [m, w, k]);
    const pick = (x: Who, confirms?: string[]) => ({ userId: x.id, vouch: 'KNOWN_PERSONALLY', ...(confirms ? { confirms } : {}) });
    await r.a.put('/circles/mine', { members: [pick(m, ['SERIOUS']), pick(w)] }).expect(422);
    const id = (await r.a.put('/circles/mine', { members: [pick(m, ALL), pick(w)] }).expect(200)).body.circle.id as string;
    await r.a.post('/circles/mine/members', pick(k, ['SINGLE'])).expect(422);
    await r.a.post('/circles/mine/members', pick(k, BOTH)).expect(200);

    const row = (x: Who) => ctx.prisma.circleMember.findUniqueOrThrow({ where: { circleId_userId: { circleId: id, userId: x.id } } });
    expect((await m.a.get('/circles/memberships').expect(200)).body[0]).toMatchObject({ status: 'INVITED', confirms: ALL });
    await k.a.post(`/circles/${id}/invite/decline`).expect(200);
    expect((await row(k)).confirms).toEqual([]);
    for (const x of [m, w]) await x.a.post(`/circles/${id}/invite/accept`, {}).expect(200);

    expect((await card(w, m, id)).confirms).toEqual(ALL);
    expect((await card(m, w, id)).confirms).toEqual([]);
    // Being in a circle stays private: outside it, its vouch isn't on the card.
    await open(m);
    await open(w);
    await w.a.post(`/circles/${id}/leave`).expect((x) => expect([200, 204]).toContain(x.status));
    const outside = await card(w, m);
    if (outside) expect(outside.confirms).toEqual([]);

    await m.a.post(`/circles/${id}/leave`).expect((x) => expect([200, 204]).toContain(x.status));
    const left = await ctx.prisma.circleMember.findMany({ where: { userId: m.id } });
    expect(left.every((x) => x.confirms.length === 0)).toBe(true);
  });

  it('someone asking to join never has a vouch put on them that they haven’t seen', async () => {
    const m = await single('Musa', 'MAN');
    const w = await single('Wura', 'WOMAN');
    const k = await single('Kunle', 'MAN');
    const r = await recommender('Ronke', [m, w, k]);
    const id = (await r.a.put('/circles/mine', { members: [m, w].map((x) => ({ userId: x.id, vouch: 'KNOWN_PERSONALLY' })) }).expect(200)).body.circle.id as string;
    await ctx.prisma.circleMember.create({ data: { circleId: id, userId: k.id, status: 'REQUESTED' } });
    await r.a.post('/circles/mine/members', { userId: k.id, vouch: 'KNOWN_PERSONALLY', confirms: ALL }).expect(200);
    expect(await ctx.prisma.circleMember.findUniqueOrThrow({ where: { circleId_userId: { circleId: id, userId: k.id } } })).toMatchObject({ status: 'ACTIVE', confirms: [] });
  });
});
