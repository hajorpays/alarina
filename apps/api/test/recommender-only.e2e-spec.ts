import { fakeJpeg } from './jpeg-fixtures';
import { api, createTestApp, H, onboard, resetDb, signInNamed, type TestContext } from './helpers';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 940 00${String(n).padStart(2, '0')}`,
  e164: `+23480394000${String(n).padStart(2, '0')}`,
  name,
});
const W = p(1, 'Bukola');
const M = p(2, 'Kayode');
const R = p(3, 'Mrs Ojo'); // married, here for her friends

type Api = ReturnType<typeof api>;
interface Who {
  cookie: string;
  a: Api;
  id: string;
}

/** Only singles take part; anyone married, engaged or in a relationship is a recommender (ADR 0048). */
describe('Recommender-only accounts', () => {
  let ctx: TestContext;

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
    await w.a.post('/matching/preferences', { action: 'OPT_IN' }).expect(200);
    return w;
  }

  const START = { consentParticipation: true, consentPreferenceProcessing: true };
  const cards = async (who: Who) => ((await who.a.get('/discover').expect(200)).body.cards as { userId: string }[]).map((c) => c.userId);

  it('asks first, and someone not single can never start matchmaking', async () => {
    const r = await person(R);
    expect((await r.a.get('/participants/me').expect(200)).body).toMatchObject({ relationshipStatus: null, recommenderOnly: false });
    expect((await r.a.post('/participants/me/start', START).expect(409)).body.code).toBe('RELATIONSHIP_STATUS_NEEDED');

    const view = (await r.a.put('/participants/me/relationship-status', { status: 'MARRIED' }).expect(200)).body;
    expect(view).toMatchObject({ status: 'NOT_STARTED', relationshipStatus: 'MARRIED', recommenderOnly: true });
    expect((await r.a.post('/participants/me/start', START).expect(403)).body.code).toBe('RECOMMENDER_ONLY');
    // Saying "single" in the same request doesn't sneak past an earlier answer: it replaces it.
    expect((await r.a.post('/participants/me/start', { ...START, relationshipStatus: 'ENGAGED' }).expect(403)).body.code).toBe('RECOMMENDER_ONLY');
    // Only the photo-only profile (ADR 0069): no answers, never activated.
    expect(await ctx.prisma.participantProfile.count({ where: { userId: r.id, OR: [{ preferences: { isNot: null } }, { activatedAt: { not: null } }] } })).toBe(0);
    await r.a.put('/participants/me/relationship-status', { status: 'NOT_A_STATUS' }).expect(400);

    // Life changes: once single, they can join.
    await r.a.put('/participants/me/relationship-status', { status: 'SINGLE' }).expect(200);
    expect((await r.a.post('/participants/me/start', START).expect(200)).body).toMatchObject({ status: 'ONBOARDING', recommenderOnly: false });
  });

  it('a recommender still helps friends: a circle of their own, and friends', async () => {
    const r = await person(R);
    await r.a.put('/participants/me/relationship-status', { status: 'MARRIED' }).expect(200);
    const w = await single(W, 'WOMAN');
    const m = await single(M, 'MAN');
    for (const f of [w, m]) {
      const { code } = (await r.a.get('/friends/code').expect(200)).body;
      await f.a.post('/friends/requests', { code }).expect(200);
      const req = (await r.a.get('/friends/requests').expect(200)).body.find((x: { userId: string }) => x.userId === f.id);
      await r.a.post(`/friends/requests/${req.id}/respond`, { accept: true }).expect(204);
    }
    const circle = (
      await r.a
        .put('/circles/mine', { listed: true, state: 'LAGOS', members: [w, m].map((f) => ({ userId: f.id, vouch: 'KNOWN_PERSONALLY' })) })
        .expect(200)
    ).body.circle;
    expect(circle.id).toBeTruthy();
    // Friends see her circle; she isn't someone they can date.
    expect((await w.a.get(`/circles/friends/${r.id}`).expect(200)).body).toMatchObject({ canJoin: true });
    expect((await r.a.get(`/circles/friends/${w.id}`).expect(200)).body).toMatchObject({ canJoin: false });
    expect(await cards(w)).not.toContain(r.id);
    await r.a.post(`/discover/${w.id}`, { action: 'INTERESTED' }).expect((res) => expect(res.status).toBeGreaterThanOrEqual(400));
  });

  it('a single who says they are now taken leaves matchmaking at once, and nobody sees them', async () => {
    const w = await single(W, 'WOMAN');
    const m = await single(M, 'MAN');
    expect(await cards(m)).toContain(w.id);

    const view = (await w.a.put('/participants/me/relationship-status', { status: 'IN_RELATIONSHIP' }).expect(200)).body;
    expect(view).toMatchObject({ status: 'WITHDRAWN', recommenderOnly: true });
    expect(await cards(m)).not.toContain(w.id);
    expect((await w.a.post('/participants/me/start', START).expect(403)).body.code).toBe('RECOMMENDER_ONLY');
    expect((await w.a.post('/participants/me/activate').expect((res) => expect(res.status).toBeGreaterThanOrEqual(400))).status).not.toBe(200);
    // The status itself is never written to the audit log.
    const log = await ctx.prisma.auditLog.findFirstOrThrow({ where: { action: 'account.relationship_status_set', actorUserId: w.id } });
    expect(JSON.stringify(log.metadata)).not.toContain('IN_RELATIONSHIP');
  });
});
