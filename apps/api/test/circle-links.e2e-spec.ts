import { fakeJpeg } from './jpeg-fixtures';
import { api, createTestApp, H, onboard, resetDb, signInNamed, type TestContext } from './helpers';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 920 00${String(n).padStart(2, '0')}`,
  e164: `+23480392000${String(n).padStart(2, '0')}`,
  name,
});

type Api = ReturnType<typeof api>;
interface Who {
  cookie: string;
  a: Api;
  id: string;
}

/** Shareable circle links (ADR 0041). */
describe('Circle links', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = 'WOMAN:MAN,MAN:WOMAN';
    process.env.REQUIRE_ID_VERIFICATION = 'false';
    ctx = await createTestApp();
  });
  afterAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = '';
    process.env.REQUIRE_ID_VERIFICATION = 'true';
    await ctx.app.close();
  });
  beforeEach(() => resetDb(ctx));

  const who = async (cookie: string): Promise<Who> => {
    const a = api(ctx, cookie);
    return { cookie, a, id: (await a.get('/auth/me').expect(200)).body.id as string };
  };
  const named = async (x: Person) => who(await signInNamed(ctx, x.phone, x.e164, x.name));

  async function finishSetup(w: Who) {
    await onboard(ctx, w.cookie);
    await w.a.patch('/participants/me/preferences', { partnerAreas: [], dealBreakers: [] }).expect(200);
    await w.a.patch('/participants/me/basics', { gender: 'WOMAN', seekingGender: 'MAN' }).expect(200);
    await w.a.post('/participants/me/activate').expect(200);
    await ctx.http().put('/api/v1/participants/me/photos/0').set(H).set('Cookie', w.cookie).set('Content-Type', 'image/jpeg').send(fakeJpeg(1080, 1350)).expect(200);
  }

  /** A coordinator with a circle of two set-up friends. */
  async function coordinator() {
    const r = await named(p(1, 'Ronke'));
    const friends: Who[] = [];
    for (const [i, name] of ['Amaka', 'Bolu'].entries()) {
      const f = await named(p(40 + i, name));
      const { code } = (await r.a.get('/friends/code').expect(200)).body;
      await f.a.post('/friends/requests', { code }).expect(200);
      const req = (await r.a.get('/friends/requests').expect(200)).body.find((x: { userId: string }) => x.userId === f.id);
      await r.a.post(`/friends/requests/${req.id}/respond`, { accept: true }).expect(204);
      friends.push(f);
    }
    const circleId = (await r.a.put('/circles/mine', { state: 'LAGOS', members: friends.map((f) => ({ userId: f.id, vouch: 'KNOWN_PERSONALLY' })) }).expect(200)).body.circle.id as string;
    // Amaka says yes, so she's a member who can share her own link.
    await finishSetup(friends[0]!);
    await friends[0]!.a.post(`/circles/${circleId}/invite/accept`, {}).expect(200);
    return { r, amaka: friends[0]!, circleId };
  }

  const status = async (circleId: string, userId: string) => (await ctx.prisma.circleMember.findUnique({ where: { circleId_userId: { circleId, userId } } }))?.status;

  const friends = async (a: string, b: string) => {
    const [lowId, highId] = [a, b].sort();
    return (await ctx.prisma.friendship.findUnique({ where: { lowId_highId: { lowId: lowId!, highId: highId! } } }))?.status ?? null;
  };

  it("the coordinator's link makes you friends first; you're in once you say yes (ADR 0056)", async () => {
    const { r, circleId } = await coordinator();
    const link = (await r.a.post(`/circles/${circleId}/link`).expect(200)).body;
    expect(link).toEqual({ token: expect.any(String), expiresAt: expect.any(String), coordinator: true });
    // Only the hash is kept.
    expect(await ctx.prisma.circleLink.count({ where: { tokenHash: link.token } })).toBe(0);

    const t = await named(p(10, 'Tola'));
    await finishSetup(t);
    expect((await t.a.post('/circles/links/claim', { token: link.token }).expect(200)).body).toEqual({ circleId, status: 'INVITED' });
    expect(await friends(r.id, t.id)).toBe('ACCEPTED');
    expect(await status(circleId, t.id)).toBe('INVITED');
    await t.a.post(`/circles/${circleId}/invite/accept`, {}).expect(200);
    expect(await status(circleId, t.id)).toBe('ACTIVE');
  });

  it('someone new says yes once their profile and photo are done', async () => {
    const { r, circleId } = await coordinator();
    const { token } = (await r.a.post(`/circles/${circleId}/link`).expect(200)).body;
    const t = await named(p(11, 'Tobi'));
    expect((await t.a.post('/circles/links/claim', { token }).expect(200)).body).toEqual({ circleId, status: 'INVITED' });
    await finishSetup(t);
    await t.a.post(`/circles/${circleId}/invite/accept`, {}).expect(200);
    expect(await status(circleId, t.id)).toBe('ACTIVE');
  });

  it("a member's link makes you the member's friend; the coordinator decides, and letting you in makes you theirs", async () => {
    const { r, amaka, circleId } = await coordinator();
    const link = (await amaka.a.post(`/circles/${circleId}/link`).expect(200)).body;
    expect(link.coordinator).toBe(false);
    const t = await named(p(12, 'Kemi'));
    await finishSetup(t);
    expect((await t.a.post('/circles/links/claim', { token: link.token }).expect(200)).body).toEqual({ circleId, status: 'INVITED' });
    expect(await friends(amaka.id, t.id)).toBe('ACCEPTED');
    expect(await friends(r.id, t.id)).toBeNull();
    await t.a.post(`/circles/${circleId}/invite/accept`, {}).expect(200);
    expect(await status(circleId, t.id)).toBe('REQUESTED');
    const requests = (await r.a.get('/circles/mine').expect(200)).body.circle.requests;
    const request = requests.find((x: { userId: string }) => x.userId === t.id);
    expect(request).toBeDefined();
    await r.a.post(`/circles/mine/requests/${request.memberId}`, { decision: 'APPROVE', vouch: 'KNOWN_PERSONALLY' }).expect(200);
    expect(await status(circleId, t.id)).toBe('ACTIVE');
    expect(await friends(r.id, t.id)).toBe('ACCEPTED');
  });

  it('stopping your links ends all of them; strangers get the same dead-link answer', async () => {
    const { r, circleId } = await coordinator();
    const first = (await r.a.post(`/circles/${circleId}/link`).expect(200)).body.token;
    const second = (await r.a.post(`/circles/${circleId}/link`).expect(200)).body.token;
    const t = await named(p(13, 'Femi'));
    await r.a.del(`/circles/${circleId}/link`).expect(204);
    for (const token of [first, second]) {
      expect((await t.a.post('/circles/links/claim', { token }).expect(404)).body.code).toBe('INVITATION_NOT_FOUND');
    }
    // Someone outside the circle can't make a link for it.
    await t.a.post(`/circles/${circleId}/link`).expect(404);
  });

  it("doesn't let someone removed back in through a link", async () => {
    const { r, amaka, circleId } = await coordinator();
    const memberId = (await r.a.get('/circles/mine').expect(200)).body.circle && (await ctx.prisma.circleMember.findFirstOrThrow({ where: { circleId, userId: amaka.id } })).id;
    await r.a.del(`/circles/mine/members/${memberId}`, { reason: 'NOT_A_FIT' }).expect(200);
    const { token } = (await r.a.post(`/circles/${circleId}/link`).expect(200)).body;
    expect((await amaka.a.post('/circles/links/claim', { token }).expect(404)).body.code).toBe('INVITATION_NOT_FOUND');
  });
});
