import { probeAsStranger } from './bola-probe';
import { InvitationDeliveryService } from '../src/nominations/invitation-delivery.service';
import { MaintenanceService } from '../src/maintenance/maintenance.service';
import { JobQueueService } from '../src/jobs/job-queue.service';
import { MockEmailProvider } from '../src/email/mock-email.provider';
import { CryptoService } from '../src/crypto/crypto.service';
import {
  api,
  codeFrom,
  createTestApp,
  emailCodeFrom,
  giveFace,
  H,
  resetDb,
  signIn,
  signInByEmail,
  signInNamed,
  tokenFromLink,
  type TestContext,
} from './helpers';

// All numbers fictional.
const A = { phone: '0803 100 0001', e164: '+2348031000001', name: 'Adaeze' };
const X = { phone: '0803 100 0002', e164: '+2348031000002', name: 'Xavier' };
const C = { phone: '0803 100 0003', e164: '+2348031000003', name: 'Chioma' };
const D = { phone: '0803 100 0004', e164: '+2348031000004', name: 'Dayo' };
const NOMINEE = { phone: '0905 200 0001', e164: '+2349052000001', name: 'Tolu' };
const OTHER_NOMINEE = { phone: '0905 200 0002', e164: '+2349052000002', name: 'Kemi' };

const DAY = 86_400_000;

// The stranger probe at the end of some scenarios sends a few thousand requests.
jest.setTimeout(600_000);

describe('Nominations & invitations (Phase 2)', () => {
  let ctx: TestContext;
  let delivery: InvitationDeliveryService;
  let maintenance: MaintenanceService;
  let email: MockEmailProvider;

  beforeAll(async () => {
    ctx = await createTestApp();
    delivery = ctx.app.get(InvitationDeliveryService);
    maintenance = ctx.app.get(MaintenanceService);
    email = ctx.app.get(MockEmailProvider);
  });
  afterAll(async () => {
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
    email.clear();
  });

  const nominate = (cookie: string, body: Record<string, unknown> = {}) =>
    ctx
      .http()
      .post('/api/v1/nominations')
      .set(H)
      .set('Cookie', cookie)
      .send({
        nomineeName: NOMINEE.name,
        phone: NOMINEE.phone,
        relationship: 'FRIEND',
        message: 'You are the kindest person I know.',
        channel: 'WHATSAPP_LINK',
        ...body,
      });

  const view = (token: string) =>
    ctx.http().post('/api/v1/invitations/view').set(H).send({ token });
  const list = async (cookie: string) =>
    (await ctx.http().get('/api/v1/nominations').set('Cookie', cookie).expect(200)).body as Array<
      Record<string, unknown>
    >;

  async function acceptAs(token: string, e164: string, extra: Record<string, unknown> = {}) {
    await ctx.http().post('/api/v1/invitations/accept/code').set(H).send({ token }).expect(202);
    return ctx
      .http()
      .post('/api/v1/invitations/accept')
      .set(H)
      .send({ token, code: codeFrom(ctx, e164), acceptTerms: true, confirmAdult: true, ...extra });
  }

  describe('creating nominations', () => {
    it('requires a signed-in matchmaker', async () => {
      await ctx.http().post('/api/v1/nominations').set(H).send({}).expect(401);
    });

    it('requires the nominator to set their name first (matchmaker onboarding)', async () => {
      const cookie = await signIn(ctx, A.phone, A.e164);
      const res = await nominate(cookie);
      expect(res.status).toBe(422);
      expect(res.body.code).toBe('NAME_REQUIRED');
      await ctx
        .http()
        .patch('/api/v1/auth/me')
        .set(H)
        .set('Cookie', cookie)
        .send({ preferredName: '<b>x</b>' })
        .expect(400);
      await ctx
        .http()
        .patch('/api/v1/auth/me')
        .set(H)
        .set('Cookie', cookie)
        .send({ preferredName: '  Adaeze  ' })
        .expect(200);
      expect(
        (await ctx.http().get('/api/v1/auth/me').set('Cookie', cookie)).body.preferredName,
      ).toBe('Adaeze');
    });

    it('creates a pending invitation only — no account, no profile — and stores nominee data encrypted', async () => {
      const cookie = await signInNamed(ctx, A.phone, A.e164, A.name);
      const usersBefore = await ctx.prisma.user.count();
      const res = await nominate(cookie).expect(201);

      expect(res.body.nomination).toMatchObject({
        nomineeName: 'Tolu',
        status: 'SENT',
        channel: 'WHATSAPP_LINK',
      });
      expect(res.body.share.link).toMatch(/^https:\/\/app\.alarina\.test\/i\/[A-Za-z0-9_-]{43}$/);
      expect(res.body.share.whatsappUrl).toMatch(/^https:\/\/wa\.me\/2349052000001\?text=/);
      expect(await ctx.prisma.user.count()).toBe(usersBefore);
      expect(await ctx.prisma.userRole.count({ where: { role: 'PARTICIPANT' } })).toBe(0);

      const token = tokenFromLink(res.body.share.link);
      const dump = JSON.stringify(
        await ctx.prisma.nomination.findMany({ include: { invitation: true } }),
      );
      for (const secret of ['Tolu', '9052000001', 'kindest', token])
        expect(dump).not.toContain(secret);
    });

    it('rejects self-nomination', async () => {
      const cookie = await signInNamed(ctx, A.phone, A.e164, A.name);
      const res = await nominate(cookie, { phone: A.phone });
      expect(res.body.code).toBe('SELF_NOMINATION');
    });

    it('rejects a duplicate pending invitation from the same matchmaker', async () => {
      const cookie = await signInNamed(ctx, A.phone, A.e164, A.name);
      await nominate(cookie).expect(201);
      const res = await nominate(cookie);
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('ALREADY_INVITED');
    });

    it('enforces the per-matchmaker daily limit', async () => {
      const cookie = await signInNamed(ctx, A.phone, A.e164, A.name);
      for (let i = 0; i < 5; i++) await nominate(cookie, { phone: `0905 300 000${i}` }).expect(201);
      const res = await nominate(cookie, { phone: '0905 300 0009' });
      expect(res.status).toBe(429);
      expect(res.body.code).toBe('NOMINATION_LIMIT');
    });

    it('does not reveal whether the nominated number already has an account', async () => {
      await signIn(ctx, NOMINEE.phone, NOMINEE.e164); // nominee already registered
      const cookie = await signInNamed(ctx, A.phone, A.e164, A.name);
      const existing = await nominate(cookie).expect(201);
      const fresh = await nominate(cookie, {
        phone: OTHER_NOMINEE.phone,
        nomineeName: 'Kemi',
      }).expect(201);
      const shape = (b: { nomination: Record<string, unknown>; share: unknown }) => ({
        ...b.nomination,
        id: 'x',
        nomineeName: 'x',
        createdAt: 'x',
        expiresAt: 'x',
        resendAvailableAt: 'x',
        share: typeof b.share,
      });
      expect(shape(existing.body)).toEqual(shape(fresh.body));
    });

    it('caps invitations to one number across unrelated matchmakers, with a generic refusal', async () => {
      for (const m of [A, X, C]) {
        const cookie = await signInNamed(ctx, m.phone, m.e164, m.name);
        await nominate(cookie).expect(201);
      }
      const cookie = await signInNamed(ctx, D.phone, D.e164, D.name);
      const res = await nominate(cookie);
      expect(res.status).toBe(422);
      expect(res.body.code).toBe('INVITATION_NOT_POSSIBLE');
      expect(res.body.message).not.toMatch(/declin|opt|account|already|exists/i);
    });
  });

  describe('isolation between matchmakers (IDOR)', () => {
    it("never shows or lets anyone act on another matchmaker's nominations", async () => {
      const a = await signInNamed(ctx, A.phone, A.e164, A.name);
      const x = await signInNamed(ctx, X.phone, X.e164, X.name);
      const { body } = await nominate(a).expect(201);
      const id = body.nomination.id as string;

      expect(await list(x)).toEqual([]);
      await ctx
        .http()
        .post(`/api/v1/nominations/${id}/withdraw`)
        .set(H)
        .set('Cookie', x)
        .expect(404);
      await ctx.http().post(`/api/v1/nominations/${id}/resend`).set(H).set('Cookie', x).expect(404);
      expect((await list(a))[0]).toMatchObject({ id, status: 'SENT' });
      // A stranger with every id in this world gets nothing (OWASP API1, ADR 0050).
      expect(await probeAsStranger(ctx)).toMatchObject({ hits: [], unchecked: [] });
    });

    it('never exposes the nominee phone number to the nominator listing', async () => {
      const a = await signInNamed(ctx, A.phone, A.e164, A.name);
      await nominate(a).expect(201);
      expect(JSON.stringify(await list(a))).not.toContain('9052000001');
    });
  });

  describe('recipient experience', () => {
    async function invite() {
      const a = await signInNamed(ctx, A.phone, A.e164, A.name);
      const res = await nominate(a).expect(201);
      return {
        a,
        token: tokenFromLink(res.body.share.link as string),
        id: res.body.nomination.id as string,
      };
    }

    it('shows the invitation to the token holder without the full phone number', async () => {
      const { token } = await invite();
      const res = await view(token).expect(200);
      expect(res.body).toMatchObject({
        state: 'OPEN',
        nominatorName: 'Adaeze',
        nomineeName: 'Tolu',
        personalMessage: 'You are the kindest person I know.',
        phoneMasked: '+234905•••0001',
      });
      expect(JSON.stringify(res.body)).not.toContain('9052000001');
    });

    it('rejects invalid and malformed tokens', async () => {
      await view('A'.repeat(43)).expect(404);
      await view('../../etc').expect(400);
    });

    it('accepts only after OTP on the nominated number, creating a matchmaker account but never a participant', async () => {
      const { a, token } = await invite();
      await ctx.http().post('/api/v1/invitations/accept/code').set(H).send({ token }).expect(202);
      expect(ctx.sms.latestFor(NOMINEE.e164)).toBeDefined();

      // Without consent: asked for it, invitation still open.
      const noConsent = await ctx
        .http()
        .post('/api/v1/invitations/accept')
        .set(H)
        .send({ token, code: codeFrom(ctx, NOMINEE.e164) });
      expect(noConsent.body.code).toBe('CONSENT_REQUIRED');
      expect((await view(token)).body.state).toBe('OPEN');

      const res = await ctx
        .http()
        .post('/api/v1/invitations/accept')
        .set(H)
        .send({ token, code: codeFrom(ctx, NOMINEE.e164), acceptTerms: true, confirmAdult: true });
      expect(res.status).toBe(200);
      expect(res.body.user.roles).toEqual(['MATCHMAKER']);
      expect(res.headers['set-cookie']).toBeDefined();

      const consent = await ctx.prisma.consentRecord.findFirstOrThrow({
        where: { userId: res.body.user.id },
      });
      expect(consent.source).toBe('INVITATION_ACCEPTANCE');
      expect((await view(token)).body).toMatchObject({
        state: 'ACCEPTED',
        nomineeName: null,
        personalMessage: null,
      });
      expect((await list(a))[0]!.status).toBe('RESPONDED');
    });

    it('rejects a wrong code and leaves the invitation open', async () => {
      const { token } = await invite();
      await ctx.http().post('/api/v1/invitations/accept/code').set(H).send({ token }).expect(202);
      const code = codeFrom(ctx, NOMINEE.e164);
      const res = await ctx
        .http()
        .post('/api/v1/invitations/accept')
        .set(H)
        .send({
          token,
          code: code === '000000' ? '111111' : '000000',
          acceptTerms: true,
          confirmAdult: true,
        });
      expect(res.status).toBe(401);
      expect((await view(token)).body.state).toBe('OPEN');
      expect(await ctx.prisma.user.count({ where: { phoneHash: { not: undefined } } })).toBe(1);
    });

    it('shows JOINED only when the nominee chooses to share it', async () => {
      const { a, token } = await invite();
      const res = await acceptAs(token, NOMINEE.e164, { letNominatorKnow: true });
      expect(res.status).toBe(200);
      expect((await list(a))[0]!.status).toBe('JOINED');
      // Friends are listed once they have their photo (ADR 0069), which the app asks for first.
      await giveFace(ctx, ([] as string[]).concat(res.headers['set-cookie'] ?? [])[0]!.split(';')[0]!);
      // Letting the nominator know also makes them friends (ADR 0032).
      const friends = await api(ctx, a).get('/circles/friends').expect(200);
      expect(friends.body).toHaveLength(1);
    });

    it('makes a decline indistinguishable from a private acceptance for the nominator', async () => {
      const a = await signInNamed(ctx, A.phone, A.e164, A.name);
      const r1 = await nominate(a).expect(201);
      const r2 = await nominate(a, { phone: OTHER_NOMINEE.phone, nomineeName: 'Kemi' }).expect(201);
      await acceptAs(tokenFromLink(r1.body.share.link), NOMINEE.e164).then((r) =>
        expect(r.status).toBe(200),
      );
      // A private acceptance makes no friendship.
      expect((await api(ctx, a).get('/circles/friends').expect(200)).body).toEqual([]);
      await ctx
        .http()
        .post('/api/v1/invitations/decline')
        .set(H)
        .send({ token: tokenFromLink(r2.body.share.link) })
        .expect(204);

      const rows = await list(a);
      const strip = (r: Record<string, unknown>) => ({
        ...r,
        id: 0,
        nomineeName: 0,
        createdAt: 0,
        expiresAt: 0,
      });
      expect(rows.map((r) => r.status)).toEqual(['RESPONDED', 'RESPONDED']);
      expect(strip(rows[0]!)).toEqual(strip(rows[1]!));
    });

    it('honours "don\'t contact me again" across all matchmakers', async () => {
      const a = await signInNamed(ctx, A.phone, A.e164, A.name);
      const x = await signInNamed(ctx, X.phone, X.e164, X.name);
      const fromA = await nominate(a).expect(201);
      const fromX = await nominate(x).expect(201);

      await ctx
        .http()
        .post('/api/v1/invitations/decline')
        .set(H)
        .send({ token: tokenFromLink(fromA.body.share.link), doNotContactAgain: true })
        .expect(204);

      expect((await view(tokenFromLink(fromX.body.share.link))).body.state).toBe('CLOSED');
      const c = await signInNamed(ctx, C.phone, C.e164, C.name);
      expect((await nominate(c)).body.code).toBe('INVITATION_NOT_POSSIBLE');
      expect(JSON.stringify(await ctx.prisma.contactSuppression.findMany())).not.toContain(
        '9052000001',
      );
    });

    it('applies the decline cooldown to new invitations', async () => {
      const { token } = await invite();
      await ctx.http().post('/api/v1/invitations/decline').set(H).send({ token }).expect(204);
      const x = await signInNamed(ctx, X.phone, X.e164, X.name);
      expect((await nominate(x)).body.code).toBe('INVITATION_NOT_POSSIBLE');
    });

    it('expires invitations at read time and via maintenance', async () => {
      const { a, token } = await invite();
      await ctx.prisma.invitation.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
      expect((await view(token)).body.state).toBe('EXPIRED');
      await ctx.http().post('/api/v1/invitations/accept/code').set(H).send({ token }).expect(409);
      expect((await list(a))[0]!.status).toBe('EXPIRED');

      const result = await maintenance.run();
      expect(result.invitationsExpired).toBe(1);
      expect((await ctx.prisma.invitation.findFirstOrThrow()).status).toBe('EXPIRED');
    });

    it('allows one resend after the waiting period, rotating the link', async () => {
      const { a, token, id } = await invite();
      await ctx.http().post(`/api/v1/nominations/${id}/resend`).set(H).set('Cookie', a).expect(409);

      await ctx.prisma.invitation.updateMany({
        data: { lastSentAt: new Date(Date.now() - 4 * DAY) },
      });
      const res = await ctx
        .http()
        .post(`/api/v1/nominations/${id}/resend`)
        .set(H)
        .set('Cookie', a)
        .expect(201);
      const newToken = tokenFromLink(res.body.share.link);
      expect(newToken).not.toBe(token);
      await view(token).expect(404);
      await view(newToken).expect(200);

      await ctx.prisma.invitation.updateMany({
        data: { lastSentAt: new Date(Date.now() - 4 * DAY) },
      });
      await ctx.http().post(`/api/v1/nominations/${id}/resend`).set(H).set('Cookie', a).expect(409);
    });

    it('lets the nominator withdraw a pending invitation', async () => {
      const { a, token, id } = await invite();
      const res = await ctx
        .http()
        .post(`/api/v1/nominations/${id}/withdraw`)
        .set(H)
        .set('Cookie', a)
        .expect(200);
      expect(res.body.status).toBe('WITHDRAWN');
      expect((await view(token)).body.state).toBe('CLOSED');
      await ctx.http().post('/api/v1/invitations/accept/code').set(H).send({ token }).expect(409);
    });
  });

  describe('SMS delivery (background job)', () => {
    it('queues the SMS, sends it discreetly with a working link, and is idempotent', async () => {
      const a = await signInNamed(ctx, A.phone, A.e164, A.name);
      const res = await nominate(a, { channel: 'SMS' }).expect(201);
      expect(res.body.share).toBeNull();

      const inv = await ctx.prisma.invitation.findFirstOrThrow();
      expect(inv.tokenHash).toBeNull();
      const job = await ctx.app
        .get(JobQueueService)
        .queue('notifications')
        .getJob(`invitation-sms-${inv.id}-1`);
      expect(job?.data).toEqual({ invitationId: inv.id, sendNumber: 1 });
      await job?.remove();

      await expect(delivery.deliverSms({ invitationId: inv.id, sendNumber: 1 })).resolves.toBe(
        'SENT',
      );
      const sms = ctx.sms.latestFor(NOMINEE.e164)!;
      expect(sms.body).toMatch(/^Adaeze has sent you a private invitation on MyAlárinà/);
      expect(sms.body.toLowerCase()).not.toMatch(/dating|match|love|relationship/);
      const link = sms.body.match(/https:\/\/\S+/)![0];
      await view(tokenFromLink(link)).expect(200);

      const before = ctx.sms.list().length;
      await expect(delivery.deliverSms({ invitationId: inv.id, sendNumber: 1 })).resolves.toBe(
        'SKIPPED_ALREADY_SENT',
      );
      expect(ctx.sms.list().length).toBe(before);
    });

    it('leaves state untouched when the provider fails, so the retry can succeed', async () => {
      const a = await signInNamed(ctx, A.phone, A.e164, A.name);
      await nominate(a, { channel: 'SMS' }).expect(201);
      const inv = await ctx.prisma.invitation.findFirstOrThrow();
      ctx.sms.simulateFailureOnce();
      await expect(delivery.deliverSms({ invitationId: inv.id, sendNumber: 1 })).rejects.toThrow();
      expect((await ctx.prisma.invitation.findFirstOrThrow()).sendCount).toBe(0);
      await expect(delivery.deliverSms({ invitationId: inv.id, sendNumber: 1 })).resolves.toBe(
        'SENT',
      );
    });

    it('does not send to a number that opted out after the job was queued', async () => {
      const a = await signInNamed(ctx, A.phone, A.e164, A.name);
      await nominate(a, { channel: 'SMS' }).expect(201);
      const inv = await ctx.prisma.invitation.findFirstOrThrow({ include: { nomination: true } });
      await ctx.prisma.contactSuppression.create({
        data: { contactHash: inv.nomination.contactHash, reason: 'NOMINEE_OPT_OUT' },
      });
      await expect(delivery.deliverSms({ invitationId: inv.id, sendNumber: 1 })).resolves.toBe(
        'SKIPPED_SUPPRESSED',
      );
    });

    it('retries (throws) when the invitation is not visible yet', async () => {
      await expect(
        delivery.deliverSms({
          invitationId: '00000000-0000-4000-8000-000000000000',
          sendNumber: 1,
        }),
      ).rejects.toThrow(/not found yet/);
    });
  });

  describe('unnamed nominators (2026-11-17)', () => {
    const NORMAL = 'tolu.ade@example.com';
    const byEmail = (cookie: string, body: Record<string, unknown> = {}) =>
      nominate(cookie, { channel: 'EMAIL', phone: undefined, email: NORMAL, ...body });

    it('keeps the nominator unnamed in the email and on the invitation page, but recorded for staff', async () => {
      const a = await signInNamed(ctx, A.phone, A.e164, A.name);
      await byEmail(a, { relationship: 'COLLEAGUE', hideMyName: true }).expect(201);
      const inv = await ctx.prisma.invitation.findFirstOrThrow({ include: { nomination: true } });
      await expect(delivery.deliverEmail({ invitationId: inv.id, sendNumber: 1 })).resolves.toBe(
        'SENT',
      );
      const mail = email.latestFor(NORMAL)!;
      expect(mail.subject).toBe('A colleague sent you a private invitation');
      expect(`${mail.subject} ${mail.text} ${mail.html}`).not.toContain('Adaeze');
      expect(mail.text).toContain('They chose not to share their name.');

      const token = tokenFromLink(mail.text.match(/https:\/\/\S+/)![0]);
      const v = (await view(token).expect(200)).body;
      expect(v.nominatorName).toBeNull();
      expect(v.relationship).toBe('COLLEAGUE');
      expect(JSON.stringify(v)).not.toContain('Adaeze');

      // MyAlárinà still knows who sent it (abuse handling, limits, provenance).
      const me = await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: 'Adaeze' } });
      expect(inv.nomination).toMatchObject({ nominatorId: me.id, hideNominator: true });
      const audit = await ctx.prisma.auditLog.findFirstOrThrow({
        where: { action: 'nomination.created', targetId: inv.nominationId },
      });
      expect(audit.actorUserId).toBe(me.id);
    });

    it('names the nominator by default', async () => {
      const a = await signInNamed(ctx, A.phone, A.e164, A.name);
      await byEmail(a).expect(201);
      const inv = await ctx.prisma.invitation.findFirstOrThrow();
      await delivery.deliverEmail({ invitationId: inv.id, sendNumber: 1 });
      expect(email.latestFor(NORMAL)!.subject).toBe('Adaeze sent you a private invitation');
    });

    it('refuses to promise anonymity on WhatsApp, where the message comes from your own number', async () => {
      const a = await signInNamed(ctx, A.phone, A.e164, A.name);
      const res = await nominate(a, { hideMyName: true }).expect(422);
      expect(res.body.code).toBe('ANONYMOUS_NOT_POSSIBLE');
      expect(await ctx.prisma.nomination.count()).toBe(0);
    });
  });

  describe('shared links (ADR 0045)', () => {
    const MINE = 'kemi.link@example.com';
    it('makes a link with no contact, which the first person to open it accepts with their own email', async () => {
      const a = await signInNamed(ctx, A.phone, A.e164, A.name);
      const res = await nominate(a, { channel: 'LINK', phone: undefined, email: undefined }).expect(201);
      expect(res.body.nomination).toMatchObject({ channel: 'LINK' });
      // No number: WhatsApp lets the nominator choose who to send it to.
      expect(res.body.share.whatsappUrl).toMatch(/^https:\/\/wa\.me\/\?text=/);
      const token = tokenFromLink(res.body.share.link as string);
      const n = await ctx.prisma.nomination.findFirstOrThrow();
      expect(n.contactEncrypted).toBeNull();
      // Nothing is sent by MyAlárinà.
      expect(email.list()).toHaveLength(0);

      expect((await view(token).expect(200)).body).toMatchObject({ state: 'OPEN', contactKind: 'LINK', emailMasked: null, phoneMasked: null });
      // A link can't stay unnamed: it comes from your own phone.
      expect((await nominate(a, { channel: 'LINK', phone: undefined, hideMyName: true })).body.code).toBe('ANONYMOUS_NOT_POSSIBLE');
      // The visitor's own email is needed.
      await ctx.http().post('/api/v1/invitations/accept/code').set(H).send({ token }).expect(400);
      await ctx.http().post('/api/v1/invitations/accept/code').set(H).send({ token, email: MINE }).expect(202);
      const acc = await ctx.http().post('/api/v1/invitations/accept').set(H).send({ token, email: MINE, code: emailCodeFrom(ctx, MINE), acceptTerms: true, confirmAdult: true });
      expect(acc.status).toBe(200);
      const inv = await ctx.prisma.invitation.findFirstOrThrow({ where: { nominationId: n.id } });
      expect(inv.status).toBe('ACCEPTED');
      // Used once: the link is closed for anyone else.
      await ctx.http().post('/api/v1/invitations/accept/code').set(H).send({ token, email: 'someone.else@example.com' }).expect(409);
    });
  });

  describe('email invitations (ADR 0022)', () => {
    const EMAIL = 'Tolu.Ade@Example.com';
    const NORMAL = 'tolu.ade@example.com';
    const byEmail = (cookie: string, body: Record<string, unknown> = {}) =>
      nominate(cookie, { channel: 'EMAIL', phone: undefined, email: EMAIL, ...body });

    async function sendEmail() {
      const a = await signInNamed(ctx, A.phone, A.e164, A.name);
      const res = await byEmail(a).expect(201);
      const inv = await ctx.prisma.invitation.findFirstOrThrow();
      await expect(delivery.deliverEmail({ invitationId: inv.id, sendNumber: 1 })).resolves.toBe(
        'SENT',
      );
      const mail = email.latestFor(NORMAL)!;
      const link = mail.text.match(/https:\/\/\S+/)![0];
      return { a, res, inv, mail, token: tokenFromLink(link) };
    }

    it('needs a valid address, and only an address', async () => {
      const a = await signInNamed(ctx, A.phone, A.e164, A.name);
      expect((await byEmail(a, { email: 'tolu@' })).body.code).toBe('INVALID_EMAIL');
      await byEmail(a, { email: undefined }).expect(400);
      expect(await ctx.prisma.nomination.count()).toBe(0);
    });

    it('queues an email (no link for the nominator) and stores the address encrypted', async () => {
      const a = await signInNamed(ctx, A.phone, A.e164, A.name);
      const res = await byEmail(a).expect(201);
      expect(res.body.share).toBeNull();
      expect(res.body.nomination).toMatchObject({ channel: 'EMAIL', status: 'SENT' });

      const inv = await ctx.prisma.invitation.findFirstOrThrow();
      expect(inv.tokenHash).toBeNull();
      const job = await ctx.app
        .get(JobQueueService)
        .queue('notifications')
        .getJob(`invitation-email-${inv.id}-1`);
      expect(job?.data).toEqual({ invitationId: inv.id, sendNumber: 1 });
      await job?.remove();

      const dump = JSON.stringify(await ctx.prisma.nomination.findMany());
      for (const s of ['tolu.ade', 'Tolu.Ade', 'example.com']) expect(dump).not.toContain(s);
    });

    it('sends a discreet email with a working link, once', async () => {
      const { inv, mail, token } = await sendEmail();
      expect(mail.subject).toBe('Adaeze sent you a private invitation');
      expect(`${mail.subject} ${mail.text}`.toLowerCase()).not.toMatch(
        /dating|match|love|relationship/,
      );
      expect(mail.tag).toBe('invitation');

      const v = (await view(token).expect(200)).body;
      expect(v).toMatchObject({
        state: 'OPEN',
        contactKind: 'EMAIL',
        phoneMasked: null,
        emailMasked: 'to•••@example.com',
      });

      const before = email.list().length;
      await expect(delivery.deliverEmail({ invitationId: inv.id, sendNumber: 1 })).resolves.toBe(
        'SKIPPED_ALREADY_SENT',
      );
      expect(email.list().length).toBe(before);
      // A job of the wrong kind never sends an SMS for an email invitation.
      await expect(delivery.deliverSms({ invitationId: inv.id, sendNumber: 2 })).resolves.toBe(
        'SKIPPED_CLOSED',
      );
    });

    it('lets the nominee accept with a code emailed to the invited address — no SMS', async () => {
      const { token } = await sendEmail();
      const sent = await ctx
        .http()
        .post('/api/v1/invitations/accept/code')
        .set(H)
        .send({ token })
        .expect(202);
      expect(sent.body).toMatchObject({ channel: 'EMAIL', sentTo: 'to•••@example.com' });
      // The only text is the nominator's own sign-in code; nothing goes to the nominee.
      expect(ctx.sms.list().filter((m) => m.to !== A.e164)).toHaveLength(0);

      const res = await ctx
        .http()
        .post('/api/v1/invitations/accept')
        .set(H)
        .send({ token, code: emailCodeFrom(ctx, NORMAL), acceptTerms: true, confirmAdult: true });
      expect(res.status).toBe(200);
      expect(res.body.user).toMatchObject({ phoneMasked: null, emailMasked: 'to•••@example.com' });
      const inv = await ctx.prisma.invitation.findFirstOrThrow();
      expect(inv.status).toBe('ACCEPTED');
      const user = await ctx.prisma.user.findUniqueOrThrow({ where: { id: inv.acceptedUserId! } });
      expect(user.emailHash).toBe(ctx.app.get(CryptoService).lookupHash(NORMAL));
      expect(user.phoneHash).toBeNull();
      expect((await view(token)).body.state).toBe('ACCEPTED');
    });

    it('never lets the visitor choose where the code goes', async () => {
      const { token } = await sendEmail();
      await ctx
        .http()
        .post('/api/v1/invitations/accept/code')
        .set(H)
        .send({ token, email: 'attacker@example.com' })
        .expect(400);
      await ctx
        .http()
        .post('/api/v1/invitations/accept/code')
        .set(H)
        .send({ token, phone: OTHER_NOMINEE.phone })
        .expect(400);
      expect(email.latestFor('attacker@example.com')).toBeUndefined();
      // The only text is the nominator's own sign-in code; nothing goes to the nominee.
      expect(ctx.sms.list().filter((m) => m.to !== A.e164)).toHaveLength(0);
    });

    it('signs an existing email member in, rather than making a second account', async () => {
      await signInByEmail(ctx, NORMAL);
      const { token } = await sendEmail();
      await ctx.http().post('/api/v1/invitations/accept/code').set(H).send({ token }).expect(202);
      await ctx
        .http()
        .post('/api/v1/invitations/accept')
        .set(H)
        .send({ token, code: emailCodeFrom(ctx, NORMAL) })
        .expect(200);
      expect(await ctx.prisma.user.count({ where: { emailHash: { not: null } } })).toBe(1);
    });

    it('honours "don\'t invite me again" for the address, whatever its case', async () => {
      const { a, token } = await sendEmail();
      await ctx
        .http()
        .post('/api/v1/invitations/decline')
        .set(H)
        .send({ token, doNotContactAgain: true })
        .expect(204);
      const x = await signInNamed(ctx, X.phone, X.e164, X.name);
      expect((await byEmail(x, { email: 'TOLU.ADE@example.com' })).body.code).toBe(
        'INVITATION_NOT_POSSIBLE',
      );
      expect((await list(a))[0]!.status).toBe('RESPONDED');
    });

    it('leaves state untouched when Brevo (the provider) fails, so the retry can succeed', async () => {
      const a = await signInNamed(ctx, A.phone, A.e164, A.name);
      await byEmail(a).expect(201);
      const inv = await ctx.prisma.invitation.findFirstOrThrow();
      email.simulateFailureOnce();
      await expect(
        delivery.deliverEmail({ invitationId: inv.id, sendNumber: 1 }),
      ).rejects.toThrow();
      expect((await ctx.prisma.invitation.findFirstOrThrow()).sendCount).toBe(0);
      await expect(delivery.deliverEmail({ invitationId: inv.id, sendNumber: 1 })).resolves.toBe(
        'SENT',
      );
    });

    it('shows the mock outbox only in development/test', async () => {
      await sendEmail();
      const res = await ctx.http().get('/api/v1/dev/email-outbox').expect(200);
      expect(res.body.notice).toMatch(/no real email/);
      expect(res.body.messages[0]).not.toHaveProperty('html');
    });
  });

  describe('retention of nominee data', () => {
    it('redacts declined nominees after 30 days and deletes the record after 180', async () => {
      const a = await signInNamed(ctx, A.phone, A.e164, A.name);
      const res = await nominate(a).expect(201);
      await ctx
        .http()
        .post('/api/v1/invitations/decline')
        .set(H)
        .send({ token: tokenFromLink(res.body.share.link) })
        .expect(204);

      await ctx.prisma.invitation.updateMany({
        data: { closedAt: new Date(Date.now() - 31 * DAY) },
      });
      expect((await maintenance.run()).nomineesRedacted).toBe(1);
      const n = await ctx.prisma.nomination.findFirstOrThrow();
      expect([n.nomineeNameEncrypted, n.contactEncrypted, n.messageEncrypted]).toEqual([
        null,
        null,
        null,
      ]);
      expect((await list(a))[0]!.nomineeName).toBeNull();

      await ctx.prisma.invitation.updateMany({
        data: { closedAt: new Date(Date.now() - 181 * DAY) },
      });
      expect((await maintenance.run()).nominationsDeleted).toBe(1);
      expect(await ctx.prisma.nomination.count()).toBe(0);
    });

    it('drops the nominee phone from accepted nominations after 30 days but keeps the name', async () => {
      const a = await signInNamed(ctx, A.phone, A.e164, A.name);
      const res = await nominate(a).expect(201);
      await acceptAs(tokenFromLink(res.body.share.link), NOMINEE.e164).then((r) =>
        expect(r.status).toBe(200),
      );
      await ctx.prisma.invitation.updateMany({
        data: { closedAt: new Date(Date.now() - 31 * DAY) },
      });
      expect((await maintenance.run()).acceptedContactsRedacted).toBe(1);
      const n = await ctx.prisma.nomination.findFirstOrThrow();
      expect(n.contactEncrypted).toBeNull();
      expect((await list(a))[0]!.nomineeName).toBe('Tolu');
    });

    it('purges old OTP challenges', async () => {
      await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone: A.phone }).expect(202);
      await ctx.prisma.otpChallenge.updateMany({
        data: { createdAt: new Date(Date.now() - 2 * DAY) },
      });
      expect((await maintenance.run()).otpChallengesPurged).toBe(1);
    });
  });

  it('keeps nominee names, phones and messages out of the audit log', async () => {
    const a = await signInNamed(ctx, A.phone, A.e164, A.name);
    const res = await nominate(a).expect(201);
    await ctx
      .http()
      .post('/api/v1/invitations/decline')
      .set(H)
      .send({ token: tokenFromLink(res.body.share.link), doNotContactAgain: true })
      .expect(204);
    const dump = JSON.stringify(
      await ctx.prisma.auditLog.findMany({ orderBy: { id: 'desc' }, take: 20 }),
      (_k, v: unknown) => (typeof v === 'bigint' ? v.toString() : v),
    );
    for (const s of ['Tolu', '9052000001', 'kindest']) expect(dump).not.toContain(s);
    expect(dump).toContain('nomination.created');
    expect(dump).toContain('invitation.declined_opted_out');
  });
});
