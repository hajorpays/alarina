import { MaintenanceService } from '../src/maintenance/maintenance.service';
import {
  api,
  createTestApp,
  emailCodeFrom,
  H,
  onboard,
  resetDb,
  signInNamed,
  type TestContext,
} from './helpers';

// Fictional people only.
const B = { phone: '0803 410 0001', e164: '+2348034100001', name: 'Bimpe' };
const GUEST = 'aunty.ronke@example.com';

describe('Guest recommendations through a trusted-circle link (ADR 0030)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(async () => {
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
  });

  /** B onboards and creates a trusted-circle link. */
  async function link(permission = 'RECOMMENDER') {
    const cookie = await signInNamed(ctx, B.phone, B.e164, B.name);
    await onboard(ctx, cookie);
    const b = api(ctx, cookie);
    const created = await b.post('/trusted-circle/invites', { permission }).expect(201);
    return { b, token: (created.body.link as string).split('/t/')[1]! };
  }

  const post = (path: string, body: object) =>
    ctx.http().post(`/api/v1/guest/recommendations${path}`).set(H).send(body);

  const recommend = (token: string, overrides: Record<string, unknown> = {}) =>
    post('', {
      token,
      email: GUEST,
      code: emailCodeFrom(ctx, GUEST),
      name: 'Ronke',
      relationship: 'FAMILY',
      note: 'Kind, honest and very patient.',
      confirmAdult: true,
      acceptTerms: true,
      ...overrides,
    });

  it('a friend without an account can recommend; the participant decides', async () => {
    const { b, token } = await link();
    const view = await post('/invite', { token }).expect(200);
    expect(view.body).toEqual({ participantName: 'Bimpe', permission: 'RECOMMENDER' });

    await post('/code', { email: GUEST }).expect(202);
    const res = await recommend(token);
    expect(res.status).toBe(201);
    expect(res.body.recommendation).toMatchObject({ status: 'SENT', participantName: 'Bimpe' });
    expect(res.body.manageUrl).toMatch(/\/g\/r\/[\w-]{43}$/);

    // No account, no session.
    const guest = await ctx.prisma.user.findFirstOrThrow({
      where: { guestAt: { not: null } },
      select: { sessions: true },
    });
    expect(guest.sessions).toHaveLength(0);

    // The participant sees it waiting, with the guest's name, and accepts it as usual.
    const received = await b.get('/recommendations/me').expect(200);
    expect(received.body).toHaveLength(1);
    expect(JSON.stringify(received.body)).toContain('Ronke');
    await b
      .post(`/recommendations/${received.body[0].id}/accept`, { shareNote: false })
      .expect(200);

    // The author sees "responded", never whether it was accepted.
    const token2 = res.body.manageUrl.split('/g/r/')[1];
    const status = await post('/status', { token: token2 }).expect(200);
    expect(status.body.status).toBe('RESPONDED');

    // The link is single-use.
    await post('/invite', { token }).expect(404);
  });

  it('only recommender links work without an account', async () => {
    const { token } = await link('MATCHMAKER');
    await post('/code', { email: GUEST }).expect(202);
    const res = await recommend(token);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('ACCOUNT_REQUIRED');
    expect(await ctx.prisma.recommendation.count()).toBe(0);
  });

  it('needs a correct code and consent, and leaves the link usable after a refusal', async () => {
    const { token } = await link();
    await post('/code', { email: GUEST }).expect(202);
    await recommend(token, { code: '000000' }).expect(401);
    await recommend(token, { acceptTerms: false }).expect(422);
    await post('/invite', { token }).expect(200);
  });

  it('can be withdrawn through the private link; the note is deleted', async () => {
    const { b, token } = await link();
    await post('/code', { email: GUEST }).expect(202);
    const res = await recommend(token, { hideMyName: true }).expect(201);
    const manage = res.body.manageUrl.split('/g/r/')[1];

    const received = await b.get('/recommendations/me').expect(200);
    expect(JSON.stringify(received.body)).not.toContain('Ronke');

    const w = await post('/withdraw', { token: manage }).expect(200);
    expect(w.body.status).toBe('WITHDRAWN');
    const rec = await ctx.prisma.recommendation.findFirstOrThrow();
    expect(rec.noteEncrypted).toBeNull();
    await post('/status', { token: 'x'.repeat(43) }).expect(404);
  });

  it('keeps the guest while a recommendation is live, removes them after', async () => {
    const { token } = await link();
    await post('/code', { email: GUEST }).expect(202);
    const res = await recommend(token).expect(201);
    const old = new Date(Date.now() - 31 * 86_400_000);
    await ctx.prisma.user.updateMany({ where: { guestAt: { not: null } }, data: { guestAt: old } });

    await ctx.app.get(MaintenanceService).run();
    expect(await ctx.prisma.user.count({ where: { guestAt: { not: null } } })).toBe(1);

    await post('/withdraw', { token: res.body.manageUrl.split('/g/r/')[1] }).expect(200);
    await ctx.app.get(MaintenanceService).run();
    expect(await ctx.prisma.user.count({ where: { guestAt: { not: null } } })).toBe(0);
  });
});
