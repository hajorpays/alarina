import { InvitationDeliveryService } from '../src/nominations/invitation-delivery.service';
import { MaintenanceService } from '../src/maintenance/maintenance.service';
import {
  createTestApp,
  emailCodeFrom,
  H,
  resetDb,
  signInByEmail,
  type TestContext,
} from './helpers';

// Fictional people only.
const GUEST = 'mrs.adeyemi@example.com';
const FRIEND = 'yinka.friend@example.com';

describe('Guest matchmakers: nominate without an account (ADR 0030)', () => {
  let ctx: TestContext;
  let delivery: InvitationDeliveryService;

  beforeAll(async () => {
    ctx = await createTestApp();
    delivery = ctx.app.get(InvitationDeliveryService);
  });
  afterAll(async () => {
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
  });

  const requestCode = (email = GUEST) =>
    ctx.http().post('/api/v1/guest/nominations/code').set(H).send({ email });

  const nominate = (overrides: Record<string, unknown> = {}) =>
    ctx
      .http()
      .post('/api/v1/guest/nominations')
      .set(H)
      .send({
        email: GUEST,
        code: emailCodeFrom(ctx, GUEST),
        nominatorName: 'Funke',
        nomineeName: 'Yinka',
        nomineeEmail: FRIEND,
        relationship: 'FRIEND',
        confirmAdult: true,
        acceptTerms: true,
        ...overrides,
      });

  const tokenOf = (url: string) => url.split('/g/')[1]!;

  it('sends an invitation without creating a sign-in-able account', async () => {
    await requestCode().expect(202);
    const res = await nominate();
    expect(res.status).toBe(201);
    expect(res.body.manageUrl).toMatch(/^https:\/\/app\.alarina\.test\/g\/[\w-]{40,}$/);
    expect(res.body.nomination).toMatchObject({ nomineeName: 'Yinka', status: 'SENT' });

    const user = await ctx.prisma.user.findFirstOrThrow({
      select: { guestAt: true, preferredName: true, sessions: true, passwordHash: true },
    });
    expect(user.guestAt).not.toBeNull();
    expect(user.preferredName).toBe('Funke');
    expect(user.sessions).toHaveLength(0);
    expect(user.passwordHash).toBeNull();
    const consent = await ctx.prisma.consentRecord.findMany({ select: { type: true } });
    expect(consent.map((c) => c.type)).toEqual(['GUEST_MATCHMAKER']);

    // The private link is emailed, with nothing about the friend in it.
    const mail = ctx.email.latestFor(GUEST)!;
    expect(mail.text).toContain(res.body.manageUrl);
    expect(mail.text).not.toContain('Yinka');

    // The invitation goes out from "Funke" like any other.
    const inv = await ctx.prisma.invitation.findFirstOrThrow();
    await delivery.deliverEmail({ invitationId: inv.id, sendNumber: 1 });
    expect(ctx.email.latestFor(FRIEND)!.text).toContain('Funke');
  });

  it('needs a correct code and the guest’s own consent', async () => {
    await requestCode().expect(202);
    await nominate({ code: '000000' }).expect(401);
    await nominate({ acceptTerms: false }).expect(422);
    expect(await ctx.prisma.nomination.count()).toBe(0);
  });

  it('keeps a guest unnamed when asked', async () => {
    await requestCode().expect(202);
    await nominate({ hideMyName: true, relationship: 'COLLEAGUE' }).expect(201);
    const inv = await ctx.prisma.invitation.findFirstOrThrow();
    await delivery.deliverEmail({ invitationId: inv.id, sendNumber: 1 });
    const text = ctx.email.latestFor(FRIEND)!.text;
    expect(text).not.toContain('Funke');
    expect(text).toContain('A colleague');
  });

  it('the private link shows status and can withdraw; a wrong link shows nothing', async () => {
    await requestCode().expect(202);
    const { body } = await nominate().expect(201);
    const token = tokenOf(body.manageUrl);

    const view = await ctx.http().get(`/api/v1/guest/nominations/${token}`).expect(200);
    expect(view.body).toMatchObject({ status: 'SENT', canWithdraw: true, canResend: false });
    expect(JSON.stringify(view.body)).not.toContain(FRIEND);

    await ctx
      .http()
      .get(`/api/v1/guest/nominations/${'x'.repeat(43)}`)
      .expect(404);

    const w = await ctx
      .http()
      .post(`/api/v1/guest/nominations/${token}/withdraw`)
      .set(H)
      .expect(200);
    expect(w.body.status).toBe('WITHDRAWN');
  });

  it('applies the usual rules: no duplicate invitation to the same friend', async () => {
    await requestCode().expect(202);
    await nominate().expect(201);
    await requestCode().expect(202);
    const again = await nominate();
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('ALREADY_INVITED');
  });

  it('a guest who later creates an account keeps their nominations', async () => {
    await requestCode().expect(202);
    await nominate().expect(201);

    await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ email: GUEST }).expect(202);
    const first = await ctx
      .http()
      .post('/api/v1/auth/otp/verify')
      .set(H)
      .send({ email: GUEST, code: emailCodeFrom(ctx, GUEST) });
    // Treated as a brand-new account: they agree to the account terms themselves.
    expect(first.status).toBe(422);
    expect(first.body.isNewAccount).toBe(true);

    const cookie = await signInByEmail(ctx, GUEST);
    const list = await ctx.http().get('/api/v1/nominations').set('Cookie', cookie).expect(200);
    expect(list.body).toHaveLength(1);
    const user = await ctx.prisma.user.findFirstOrThrow({ select: { guestAt: true } });
    expect(user.guestAt).toBeNull();
  });

  it('removes a guest once none of their nominations remain', async () => {
    await requestCode().expect(202);
    await nominate().expect(201);
    await ctx.prisma.nomination.deleteMany();
    await ctx.prisma.user.updateMany({ data: { guestAt: new Date(Date.now() - 31 * 86_400_000) } });
    await ctx.app.get(MaintenanceService).run();
    expect(await ctx.prisma.user.count()).toBe(0);
  });
});
