import { MockEmailProvider } from '../src/email/mock-email.provider';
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

/**
 * Vouched launch (ADR 0064): the team approves recommenders; an approved recommender vouches for a
 * single by letting them into a circle or recommending them; the vouch (not an ID check) unlocks
 * being open.
 */
describe('Recommenders and vouched launch (ADR 0064)', () => {
  let ctx: TestContext;
  jest.setTimeout(180_000);

  beforeAll(async () => {
    process.env.VOUCHED_LAUNCH = 'true';
    process.env.REQUIRE_ID_VERIFICATION = '';
    delete process.env.REQUIRE_ID_VERIFICATION;
    process.env.MATCHING_ALLOWED_PAIRINGS = 'WOMAN:MAN,MAN:WOMAN';
    process.env.REQUIRE_PHOTO = 'true';
    process.env.PLATFORM_PROPOSALS = 'false';
    process.env.TEAM_ALERT_EMAIL = 'team.alerts@example.com';
    process.env.ADMIN_WEB_URL = 'https://admin.example.com';
    ctx = await createTestApp();
  });
  afterAll(async () => {
    process.env.VOUCHED_LAUNCH = 'false';
    process.env.REQUIRE_ID_VERIFICATION = 'true';
    process.env.MATCHING_ALLOWED_PAIRINGS = '';
    process.env.REQUIRE_PHOTO = 'false';
    process.env.PLATFORM_PROPOSALS = 'true';
    delete process.env.TEAM_ALERT_EMAIL;
    delete process.env.ADMIN_WEB_URL;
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

  async function staff(n: number, role: 'OPERATIONS_ADMIN' | 'SUPPORT_AGENT' | 'SUPER_ADMIN'): Promise<Who> {
    const s = await person(p(80 + n, ['Staffa', 'Staffb', 'Staffc', 'Staffd', 'Staffe', 'Stafff', 'Staffg', 'Staffh'][n]!));
    await ctx.prisma.userRole.create({ data: { userId: s.id, role } });
    return s;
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

  const FILLERS = ['Tobi', 'Uche', 'Vivian', 'Wale', 'Yemi', 'Zara', 'Ama', 'Bola', 'Kemi', 'Dami', 'Efe', 'Femi'];
  let filler = 0;
  /** A circle never starts empty (ADR 0036): two friends of the owner. */
  async function starters(owner: Who) {
    const out: { userId: string; vouch: 'KNOWN_PERSONALLY' }[] = [];
    for (let i = 0; i < 2; i++) {
      const n = filler++;
      const f = await person(p(50 + n, FILLERS[n]!));
      await befriend(owner, f);
      out.push({ userId: f.id, vouch: 'KNOWN_PERSONALLY' });
    }
    return out;
  }

  const APPLY = { about: 'I host a monthly book club and know lots of lovely single friends.', heardFrom: 'A friend', agree: true };

  async function approvedRecommender(n: number, name: string, ops: Who): Promise<Who> {
    const r = await person(p(n, name));
    await r.a.post('/recommenders/apply', APPLY).expect(200);
    await ops.a.post(`/admin/recommenders/${r.id}/decision`, { decision: 'APPROVE' }).expect(200);
    return r;
  }

  it('the team approves a recommender before they can start a circle or recommend', async () => {
    const ops = await staff(1, 'OPERATIONS_ADMIN');
    const r = await person(p(1, 'Adaeze'));
    const members = await starters(r);

    expect((await r.a.get('/recommenders/me').expect(200)).body).toMatchObject({ approvalRequired: true, status: 'NONE', canVouch: false });
    const refused = await r.a.put('/circles/mine', { members }).expect(403);
    expect(refused.body.code).toBe('RECOMMENDER_NOT_APPROVED');

    await r.a.post('/recommenders/apply', { ...APPLY, agree: false }).expect(400);
    await r.a.post('/recommenders/apply', { ...APPLY, about: 'too short' }).expect(400);
    expect((await r.a.post('/recommenders/apply', APPLY).expect(200)).body).toMatchObject({ status: 'PENDING', canVouch: false });
    expect((await r.a.post('/recommenders/apply', APPLY).expect(409)).body.code).toBe('ALREADY_APPLIED');

    const queue = (await ops.a.get('/admin/recommenders?status=PENDING').expect(200)).body;
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ userId: r.id, firstName: 'Adaeze', status: 'PENDING' });
    expect(queue[0].email).toBeUndefined(); // full address for super admins only
    const detail = (await ops.a.get(`/admin/recommenders/${r.id}`).expect(200)).body;
    expect(detail.about).toBe(APPLY.about);

    await ops.a.post(`/admin/recommenders/${r.id}/decision`, { decision: 'APPROVE' }).expect(200);
    expect((await r.a.get('/recommenders/me').expect(200)).body).toMatchObject({ status: 'APPROVED', canVouch: true });
    await r.a.put('/circles/mine', { members }).expect(200);

    const actions = (await ctx.prisma.auditLog.findMany({ where: { action: { startsWith: 'admin.recommender' } } })).map((x) => x.action);
    expect(actions).toEqual(expect.arrayContaining(['admin.recommenders_listed', 'admin.recommender_viewed', 'admin.recommender_approved']));
  });

  it('while the application is pending you can set up your circle; its invites wait, unseen, until approval', async () => {
    const ops = await staff(2, 'OPERATIONS_ADMIN');
    const r = await person(p(30, 'Funke'));
    const w = await single(p(31, 'Halima'), 'WOMAN');
    await befriend(r, w);
    await r.a.post('/recommenders/apply', APPLY).expect(200);
    // The team hears about it by email, with a link and no name.
    await new Promise((done) => setImmediate(done));
    const alert = ctx.app.get(MockEmailProvider).list().find((m) => m.to === 'team.alerts@example.com');
    expect(alert?.subject).toBe('New recommender application');
    expect(alert?.text).toContain('https://admin.example.com/recommenders');
    expect(`${alert?.text}${alert?.html}`).not.toMatch(/Funke/);

    const circle = (await r.a.put('/circles/mine', { members: await starters(r) }).expect(200)).body.circle.id as string;
    await r.a.post('/circles/mine/members', { userId: w.id, vouch: 'KNOWN_PERSONALLY' }).expect(200);
    const invited = async () => (await w.a.get('/circles/memberships').expect(200)).body.filter((m: { status: string }) => m.status === 'INVITED');
    const told = () => ctx.prisma.notification.count({ where: { userId: w.id, kind: 'CIRCLE_UPDATE' } });

    // Nothing reaches the friend yet, and the invite can't be used.
    expect(await invited()).toHaveLength(0);
    expect(await told()).toBe(0);
    expect((await w.a.post(`/circles/${circle}/invite/accept`, { showInCircle: true }).expect(409)).body.message).toBe('This circle isn’t taking new members right now.');
    // Recommending a friend still needs approval.
    expect((await r.a.post('/recommendations/friend', { friendId: w.id, relationship: 'FRIEND' })).status).toBe(403);

    // Approved: the invite appears and they're told.
    await ops.a.post(`/admin/recommenders/${r.id}/decision`, { decision: 'APPROVE' }).expect(200);
    expect(await invited()).toHaveLength(1);
    expect(await told()).toBe(1);
    await w.a.post(`/circles/${circle}/invite/accept`, { showInCircle: true }).expect(200);
  });

  it('someone who never applied still can’t start a circle', async () => {
    const r = await person(p(32, 'Gbenga'));
    expect((await r.a.put('/circles/mine', { members: await starters(r) }).expect(403)).body.code).toBe('RECOMMENDER_NOT_APPROVED');
  });

  it('only operations and super admins see the queue', async () => {
    const support = await staff(2, 'SUPPORT_AGENT');
    const member = await person(p(3, 'Chidi'));
    await support.a.get('/admin/recommenders').expect(403);
    await member.a.get('/admin/recommenders').expect(403);
    await member.a.post(`/admin/recommenders/${member.id}/decision`, { decision: 'APPROVE' }).expect(403);
  });

  it('a decline needs a reason and allows a new application later', async () => {
    const ops = await staff(3, 'OPERATIONS_ADMIN');
    const r = await person(p(4, 'Dayo'));
    await r.a.post('/recommenders/apply', APPLY).expect(200);
    await ops.a.post(`/admin/recommenders/${r.id}/decision`, { decision: 'DECLINE' }).expect(422);
    await ops.a.post(`/admin/recommenders/${r.id}/decision`, { decision: 'DECLINE', reason: 'NOT_ENOUGH_INFO' }).expect(200);
    const me = (await r.a.get('/recommenders/me').expect(200)).body;
    expect(me.status).toBe('DECLINED');
    expect(me.canApplyAgainAt).not.toBeNull();
    await r.a.post('/recommenders/apply', APPLY).expect(409);
  });

  it('a recommendation from an approved friend vouches; "Be open" unlocks only then', async () => {
    const ops = await staff(4, 'OPERATIONS_ADMIN');
    const w = await single(p(5, 'Funke'), 'WOMAN');
    const stranger = await person(p(6, 'Gbenga'));
    const before = (await w.a.get('/participants/me').expect(200)).body;
    expect(before).toMatchObject({ vouched: false, canBeOpen: false, vouchedLaunch: true });
    expect((await w.a.post('/matching/preferences', { action: 'OPT_IN' }).expect(409)).body.code).toBe('OPEN_NEEDS_VOUCH');

    // A friend who isn't approved can't recommend; a stranger can't either.
    await befriend(stranger, w);
    expect((await stranger.a.post('/recommendations/friend', { friendId: w.id, relationship: 'FRIEND' }).expect(403)).body.code).toBe('RECOMMENDER_NOT_APPROVED');

    const r = await approvedRecommender(7, 'Halima', ops);
    expect((await r.a.post('/recommendations/friend', { friendId: w.id, relationship: 'FRIEND' }).expect(404)).body.code).toBe('NOT_FRIENDS');
    await befriend(r, w);
    await r.a.post('/recommendations/friend', { friendId: w.id, relationship: 'FRIEND', acquaintance: 'THREE_TO_10_YEARS', note: 'Kind and funny.' }).expect(201);

    const got = (await w.a.get('/recommendations/me').expect(200)).body;
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ recommenderName: 'Halima', status: 'PENDING', note: 'Kind and funny.' });
    expect((await w.a.get('/participants/me').expect(200)).body.vouched).toBe(false); // not until she accepts
    await w.a.post(`/recommendations/${got[0].id}/accept`, { shareNote: false }).expect(200);
    expect((await w.a.get('/participants/me').expect(200)).body).toMatchObject({ vouched: true, canBeOpen: true });
    await w.a.post('/matching/preferences', { action: 'OPT_IN' }).expect(200);

    // The team sees who vouched for her, and counts against the recommender.
    const support = await staff(5, 'SUPER_ADMIN');
    const member = (await support.a.get(`/admin/users/${w.id}`).expect(200)).body;
    expect(member.vouchedBy).toEqual([expect.objectContaining({ recommenderId: r.id, firstName: 'Halima', how: 'RECOMMENDATION', recommenderStatus: 'APPROVED' })]);
    const row = (await ops.a.get('/admin/recommenders?status=APPROVED').expect(200)).body.find((x: { userId: string }) => x.userId === r.id);
    expect(row.vouchedFor).toEqual({ circleMembers: 0, recommendations: 1 });
  });

  it('a place in an approved recommender’s circle vouches; a pause stops new people, not existing ones', async () => {
    const ops = await staff(6, 'OPERATIONS_ADMIN');
    const r = await approvedRecommender(8, 'Ifeoma', ops);
    const w = await single(p(9, 'Jumoke'), 'WOMAN');
    const m = await single(p(10, 'Kunle'), 'MAN');
    const circle = (await r.a.put('/circles/mine', { members: await starters(r) }).expect(200)).body.circle.id as string;

    await befriend(r, w);
    await r.a.post('/circles/mine/members', { userId: w.id, vouch: 'KNOWN_PERSONALLY' }).expect(200);
    await w.a.post(`/circles/${circle}/invite/accept`, { showInCircle: true }).expect(200);
    expect((await w.a.get('/participants/me').expect(200)).body).toMatchObject({ vouched: true, canBeOpen: true });

    await ops.a.post(`/admin/recommenders/${r.id}/decision`, { decision: 'PAUSE' }).expect(422);
    await ops.a.post(`/admin/recommenders/${r.id}/decision`, { decision: 'PAUSE', reason: 'UNDER_REVIEW' }).expect(200);
    expect((await r.a.get('/recommenders/me').expect(200)).body).toMatchObject({ status: 'PAUSED', canVouch: false });

    // Paused: can't bring anyone new in, by adding them or by an invite already sent.
    await befriend(r, m);
    expect((await r.a.post('/circles/mine/members', { userId: m.id, vouch: 'KNOWN_PERSONALLY' }).expect(403)).body.code).toBe('RECOMMENDER_PAUSED');
    expect((await r.a.post('/recommendations/friend', { friendId: m.id, relationship: 'FRIEND' }).expect(403)).body.code).toBe('RECOMMENDER_PAUSED');
    // People already vouched for keep their place.
    expect((await w.a.get('/participants/me').expect(200)).body.vouched).toBe(true);

    await ops.a.post(`/admin/recommenders/${r.id}/decision`, { decision: 'RESTORE' }).expect(200);
    await r.a.post('/circles/mine/members', { userId: m.id, vouch: 'KNOWN_PERSONALLY' }).expect(200);
  });

  it('an invite sent before a pause waits: the invited person is told only that the circle isn’t taking people', async () => {
    const ops = await staff(7, 'OPERATIONS_ADMIN');
    const r = await approvedRecommender(12, 'Mofe', ops);
    const w = await single(p(13, 'Ngozi'), 'WOMAN');
    const circle = (await r.a.put('/circles/mine', { members: await starters(r) }).expect(200)).body.circle.id as string;
    await befriend(r, w);
    await r.a.post('/circles/mine/members', { userId: w.id, vouch: 'KNOWN_PERSONALLY' }).expect(200);
    await ops.a.post(`/admin/recommenders/${r.id}/decision`, { decision: 'PAUSE', reason: 'UNDER_REVIEW' }).expect(200);

    const res = await w.a.post(`/circles/${circle}/invite/accept`, { showInCircle: true }).expect(409);
    expect(res.body.message).toBe('This circle isn’t taking new members right now.');
    expect(JSON.stringify(res.body)).not.toMatch(/pause|recommender/i);
    expect((await w.a.get('/participants/me').expect(200)).body.vouched).toBe(false);
  });

  it('a recommendation from someone who was never approved does not vouch', async () => {
    const w = await single(p(15, 'Pelumi'), 'WOMAN');
    const old = await person(p(16, 'Remi'));
    // As if written before approvals existed, by someone with no approval on record.
    await ctx.prisma.recommendation.create({ data: { participantId: w.id, recommenderId: old.id, relationship: 'FRIEND', status: 'ACCEPTED', respondedAt: new Date() } });
    expect((await w.a.get('/participants/me').expect(200)).body).toMatchObject({ vouched: false, canBeOpen: false });
  });
});
