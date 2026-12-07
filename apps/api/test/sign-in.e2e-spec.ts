import { CLIENT_HEADER, CLIENT_HEADER_VALUE_NATIVE } from '@alarina/shared';
import { MockGoogleProvider } from '../src/auth/google/mock-google.provider';
import {
  api,
  createTestApp,
  emailCodeFrom,
  H,
  resetDb,
  signInByEmail,
  type TestContext,
} from './helpers';

// Fictional addresses only.
const EMAIL = 'funmi.code@example.com';
const DAY = 86_400_000;
const APP = { [CLIENT_HEADER]: CLIENT_HEADER_VALUE_NATIVE };

function cookieOf(res: { headers: Record<string, unknown> }, name: string): string | undefined {
  const all = ([] as string[]).concat((res.headers['set-cookie'] as string[] | undefined) ?? []);
  return all.find((c) => c.startsWith(`${name}=`))?.split(';')[0];
}

describe('No passwords: email codes, Google, and staying signed in (ADR 0029, 0051)', () => {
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

  /** Signs in from the phone app: the token comes back in the body (ADR 0025). */
  async function appSignIn(email = EMAIL): Promise<string> {
    await ctx.http().post('/api/v1/auth/otp/request').set(APP).send({ email }).expect(202);
    const res = await ctx
      .http()
      .post('/api/v1/auth/otp/verify')
      .set(APP)
      .send({ email, code: emailCodeFrom(ctx, email), acceptTerms: true, confirmAdult: true })
      .expect(200);
    return res.body.sessionToken as string;
  }
  const fromApp = (token: string, path = '/api/v1/auth/me') =>
    ctx.http().get(path).set(APP).set('Authorization', `Bearer ${token}`);
  const sessionOf = () => ctx.prisma.session.findFirstOrThrow({ orderBy: { createdAt: 'desc' } });

  describe('one way in', () => {
    it('signs new and returning people in with an email code; there is no password anywhere', async () => {
      const first = await signInByEmail(ctx, EMAIL);
      const me = await ctx.http().get('/api/v1/auth/me').set('Cookie', first).expect(200);
      expect(me.body.signInMethods).toEqual({ google: false, apple: false });
      // Returning: the same code flow, same account.
      await signInByEmail(ctx, EMAIL);
      expect(await ctx.prisma.user.count()).toBe(1);

      await ctx.http().post('/api/v1/auth/password/sign-in').set(H).send({ email: EMAIL, password: 'lagoon-mango-73' }).expect(404);
      await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ email: EMAIL }).expect(202);
      const withPassword = await ctx
        .http()
        .post('/api/v1/auth/otp/verify')
        .set(H)
        .send({ email: EMAIL, code: emailCodeFrom(ctx, EMAIL), newPassword: 'lagoon-mango-73' });
      expect(withPassword.status).toBe(400);
    });
  });

  describe('staying signed in', () => {
    it('keeps the phone app signed in while it is used, long past the web limits', async () => {
      const token = await appSignIn();
      await fromApp(token).expect(200);
      expect((await sessionOf()).app).toBe(true);

      // Unused for 100 days (the web would have ended it after 7), then used again: still in,
      // and the session slides forward.
      await ctx.prisma.session.updateMany({ data: { createdAt: new Date(Date.now() - 120 * DAY), lastSeenAt: new Date(Date.now() - 100 * DAY), expiresAt: new Date(Date.now() - DAY) } });
      await fromApp(token).expect(200);
      expect((await sessionOf()).expiresAt.getTime()).toBeGreaterThan(Date.now() + 170 * DAY);
    });

    it('signs a phone out after six months unused, and at once on sign-out', async () => {
      const token = await appSignIn();
      await fromApp(token).expect(200);
      await ctx.prisma.session.updateMany({ data: { lastSeenAt: new Date(Date.now() - 181 * DAY) } });
      await fromApp(token).expect(401);

      const again = await appSignIn();
      await fromApp(again).expect(200);
      await ctx.http().post('/api/v1/auth/logout').set(APP).set('Authorization', `Bearer ${again}`).expect(204);
      await fromApp(again).expect(401);
    });

    it('keeps the web limits for browsers, and a token used late can\'t be turned into a phone session', async () => {
      const cookie = await signInByEmail(ctx, EMAIL);
      await ctx.http().get('/api/v1/auth/me').set('Cookie', cookie).expect(200);
      expect((await sessionOf()).app).toBe(false);
      await ctx.prisma.session.updateMany({ data: { lastSeenAt: new Date(Date.now() - 8 * DAY) } });
      await ctx.http().get('/api/v1/auth/me').set('Cookie', cookie).expect(401);

      // A browser session's token, replayed as the app's Bearer an hour after sign-in.
      const late = await signInByEmail(ctx, 'late.claim@example.com');
      const token = late.split('=')[1]!;
      await ctx.prisma.session.updateMany({ where: { app: false, revokedAt: null }, data: { createdAt: new Date(Date.now() - 60 * 60_000) } });
      await fromApp(token).expect(200);
      expect((await ctx.prisma.session.findFirstOrThrow({ where: { revokedAt: null } })).app).toBe(false);
    });

    it('never keeps staff signed in: the app refuses them and ends the session (ADR 0054)', async () => {
      const token = await appSignIn();
      const user = await ctx.prisma.user.findFirstOrThrow({ select: { id: true } });
      await ctx.prisma.userRole.create({ data: { userId: user.id, role: 'SUPPORT_AGENT' } });
      const refused = await fromApp(token).expect(403);
      expect(refused.body.code).toBe('STAFF_NOT_IN_APP');
      expect((await sessionOf()).app).toBe(false);
      await fromApp(token).expect(401);
    });
  });

  describe("confirm it's you (step-up)", () => {
    async function staff() {
      const cookie = await signInByEmail(ctx, EMAIL);
      const user = await ctx.prisma.user.findFirstOrThrow({ select: { id: true } });
      await ctx.prisma.userRole.create({ data: { userId: user.id, role: 'OPERATIONS_ADMIN' } });
      await ctx.prisma.session.updateMany({ where: { userId: user.id }, data: { createdAt: new Date(Date.now() - 45 * 60_000) } });
      return api(ctx, cookie);
    }

    it('emails a code to your own address; a wrong one keeps the session, the right one swaps in a fresh one', async () => {
      const before = await staff();
      expect((await before.put('/admin/pauses/MESSAGING', { paused: true })).body.code).toBe('REAUTH_REQUIRED');

      ctx.email.clear();
      await before.post('/auth/reauth/code').expect(204);
      const code = emailCodeFrom(ctx, EMAIL);
      const wrong = await before.post('/auth/reauth', { code: code === '000000' ? '111111' : '000000' });
      expect(wrong.status).toBe(403);
      expect(wrong.body.code).toBe('WRONG_CODE');
      await before.get('/auth/me').expect(200);

      const ok = await before.post('/auth/reauth', { code });
      expect(ok.status).toBe(200);
      const fresh = cookieOf(ok, 'alarina_session')!;
      expect(fresh).toBeDefined();
      await before.get('/auth/me').expect(401);
      await api(ctx, fresh).put('/admin/pauses/MESSAGING', { paused: false }).expect(200);
    });

    it("keeps sign-in codes and confirm codes apart", async () => {
      const before = await staff();
      // A sign-in code can't confirm an action...
      ctx.email.clear();
      await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ email: EMAIL }).expect(202);
      await before.post('/auth/reauth', { code: emailCodeFrom(ctx, EMAIL) }).expect(403);
      // ...and a confirm code can't sign anyone in.
      ctx.email.clear();
      await before.post('/auth/reauth/code').expect(204);
      const res = await ctx.http().post('/api/v1/auth/otp/verify').set(H).send({ email: EMAIL, code: emailCodeFrom(ctx, EMAIL) });
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('OTP_INVALID');
    });

    it('needs a signed-in session', async () => {
      await ctx.http().post('/api/v1/auth/reauth/code').set(H).expect(401);
      await ctx.http().post('/api/v1/auth/reauth').set(H).send({ code: '123456' }).expect(401);
    });
  });

  describe('Google', () => {
    /** Runs the whole redirect dance against the mock provider. Returns the callback response. */
    async function google(email: string) {
      const start = await ctx.http().get('/api/v1/auth/google/start?next=/home').expect(302);
      const flow = cookieOf(start, 'alarina_google_flow')!;
      const to = new URL(start.headers.location as string);
      const state = to.searchParams.get('state')!;
      const code = MockGoogleProvider.code(email, to.searchParams.get('nonce')!);
      return ctx
        .http()
        .get(`/api/v1/auth/google/callback?code=${code}&state=${state}`)
        .set('Cookie', flow);
    }

    it('a new person consents before any account exists', async () => {
      const cb = await google('ngozi.g@example.com');
      expect(cb.status).toBe(302);
      expect(cb.headers.location).toBe('https://app.alarina.test/sign-in/google?next=%2Fhome');
      expect(await ctx.prisma.user.count()).toBe(0);
      const pending = cookieOf(cb, 'alarina_google_pending')!;

      const view = await ctx.http().get('/api/v1/auth/google/pending').set('Cookie', pending);
      expect(view.status).toBe(200);
      expect(view.body.emailMasked).not.toContain('ngozi.g@');

      await ctx
        .http()
        .post('/api/v1/auth/google/complete')
        .set(H)
        .set('Cookie', pending)
        .send({})
        .expect(422);
      const done = await ctx
        .http()
        .post('/api/v1/auth/google/complete')
        .set(H)
        .set('Cookie', pending)
        .send({ acceptTerms: true, confirmAdult: true });
      expect(done.status).toBe(200);
      expect(done.body.isNewAccount).toBe(true);
      expect(done.body.user.signInMethods.google).toBe(true);
      expect(done.body.user.roles).toEqual(['MATCHMAKER']);

      // The pending sign-in is single-use.
      await ctx
        .http()
        .post('/api/v1/auth/google/complete')
        .set(H)
        .set('Cookie', pending)
        .send({ acceptTerms: true, confirmAdult: true })
        .expect(410);

      // Next time, Google signs straight in.
      const again = await google('ngozi.g@example.com');
      expect(again.headers.location).toBe('https://app.alarina.test/home');
      expect(cookieOf(again, 'alarina_session')).toBeDefined();
    });

    it('links to an existing account with the same verified email', async () => {
      const cookie = await signInByEmail(ctx, 'tunde.link@example.com');
      const cb = await google('tunde.link@example.com');
      expect(cb.headers.location).toBe('https://app.alarina.test/home');
      expect(await ctx.prisma.user.count()).toBe(1);
      const me = await ctx.http().get('/api/v1/auth/me').set('Cookie', cookie).expect(200);
      expect(me.body.signInMethods.google).toBe(true);
    });

    it('rejects a callback whose state does not match (login CSRF)', async () => {
      const start = await ctx.http().get('/api/v1/auth/google/start').expect(302);
      const flow = cookieOf(start, 'alarina_google_flow')!;
      const nonce = new URL(start.headers.location as string).searchParams.get('nonce')!;
      const cb = await ctx
        .http()
        .get(
          `/api/v1/auth/google/callback?code=${MockGoogleProvider.code('x@example.com', nonce)}&state=forged`,
        )
        .set('Cookie', flow);
      expect(cb.headers.location).toBe('https://app.alarina.test/sign-in?google=failed');
      expect(await ctx.prisma.pendingGoogleSignIn.count()).toBe(0);
    });

    it('never redirects off-site after sign-in', async () => {
      const start = await ctx
        .http()
        .get('/api/v1/auth/google/start?next=//evil.example.com')
        .expect(302);
      const flow = decodeURIComponent(cookieOf(start, 'alarina_google_flow')!.split('=')[1]!);
      expect(JSON.parse(flow).next).toBe('/home');
    });

    it('does not sign in a suspended account', async () => {
      await signInByEmail(ctx, 'sus.g@example.com');
      await ctx.prisma.user.updateMany({ data: { status: 'SUSPENDED' } });
      const cb = await google('sus.g@example.com');
      expect(cb.headers.location).toBe('https://app.alarina.test/sign-in?google=unavailable');
      expect(cookieOf(cb, 'alarina_session')).toBeUndefined();
    });
  });
});
