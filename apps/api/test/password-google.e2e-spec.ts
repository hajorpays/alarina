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
const EMAIL = 'funmi.password@example.com';
const PASSWORD = 'lagoon-mango-73';

function cookieOf(res: { headers: Record<string, unknown> }, name: string): string | undefined {
  const all = ([] as string[]).concat((res.headers['set-cookie'] as string[] | undefined) ?? []);
  return all.find((c) => c.startsWith(`${name}=`))?.split(';')[0];
}

describe('Email + password and Google sign-in (ADR 0029)', () => {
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

  /** Creates an account and sets its password through the email-code flow. */
  async function registerWithPassword(email = EMAIL, password = PASSWORD) {
    await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ email }).expect(202);
    return ctx
      .http()
      .post('/api/v1/auth/otp/verify')
      .set(H)
      .send({
        email,
        code: emailCodeFrom(ctx, email),
        acceptTerms: true,
        confirmAdult: true,
        newPassword: password,
      });
  }

  const passwordSignIn = (email: string, password: string) =>
    ctx.http().post('/api/v1/auth/password/sign-in').set(H).send({ email, password });

  describe('passwords', () => {
    it('sets a password with an email code, then signs in with it; only a hash is stored', async () => {
      const reg = await registerWithPassword();
      expect(reg.status).toBe(200);
      expect(reg.body.user.signInMethods).toEqual({ password: true, google: false, apple: false });

      const user = await ctx.prisma.user.findFirstOrThrow({ select: { passwordHash: true } });
      expect(user.passwordHash).toMatch(/^\$argon2id\$/);
      expect(user.passwordHash).not.toContain(PASSWORD);

      const res = await passwordSignIn(EMAIL, PASSWORD);
      expect(res.status).toBe(200);
      expect(cookieOf(res, 'alarina_session')).toBeDefined();
    });

    it('refuses weak passwords', async () => {
      const res = await registerWithPassword(EMAIL, 'password123');
      expect(res.status).toBe(422);
      expect(res.body.code).toBe('WEAK_PASSWORD');
    });

    it('gives the same answer for an unknown email, no password, and a wrong password', async () => {
      await registerWithPassword();
      await signInByEmail(ctx, 'code.only@example.com'); // account without a password
      const answers = await Promise.all([
        passwordSignIn('nobody@example.com', PASSWORD),
        passwordSignIn('code.only@example.com', PASSWORD),
        passwordSignIn(EMAIL, 'wrong-password-1'),
      ]);
      for (const r of answers) {
        expect(r.status).toBe(401);
        expect(r.body).toEqual(answers[0].body);
        expect(r.body.code).toBe('INVALID_CREDENTIALS');
      }
    });

    it('pauses password sign-in after repeated failures, without revealing it', async () => {
      await registerWithPassword();
      for (let i = 0; i < 5; i++) await passwordSignIn(EMAIL, `wrong-password-${i}`).expect(401);
      // Even the right password is refused while paused, with the usual answer.
      const res = await passwordSignIn(EMAIL, PASSWORD);
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('INVALID_CREDENTIALS');
      // An email code still works, and resetting the password lifts the pause.
      expect((await registerWithPassword(EMAIL, 'new-lagoon-pass-9')).status).toBe(200);
      await passwordSignIn(EMAIL, 'new-lagoon-pass-9').expect(200);
    });

    it('resetting the password signs out every other device', async () => {
      await registerWithPassword();
      const old = cookieOf(await passwordSignIn(EMAIL, PASSWORD), 'alarina_session')!;
      await ctx.http().get('/api/v1/auth/me').set('Cookie', old).expect(200);
      expect((await registerWithPassword(EMAIL, 'another-lagoon-42')).status).toBe(200);
      await ctx.http().get('/api/v1/auth/me').set('Cookie', old).expect(401);
      await passwordSignIn(EMAIL, PASSWORD).expect(401);
    });
  });

  describe("confirm it's you (staff step-up)", () => {
    it('a wrong password is a 403 that keeps the session; the right one swaps in a fresh session', async () => {
      const reg = await registerWithPassword();
      const old = cookieOf(reg, 'alarina_session')!;
      const user = await ctx.prisma.user.findFirstOrThrow({ select: { id: true } });
      await ctx.prisma.userRole.create({ data: { userId: user.id, role: 'OPERATIONS_ADMIN' } });
      await ctx.prisma.session.updateMany({ where: { userId: user.id }, data: { createdAt: new Date(Date.now() - 45 * 60_000) } });
      const before = api(ctx, old);
      expect((await before.put('/admin/pauses/MESSAGING', { paused: true })).body.code).toBe('REAUTH_REQUIRED');

      const wrong = await before.post('/auth/reauth', { password: 'not-the-password-1' });
      expect(wrong.status).toBe(403);
      expect(wrong.body.code).toBe('WRONG_PASSWORD');
      await before.get('/auth/me').expect(200);

      const ok = await before.post('/auth/reauth', { password: PASSWORD });
      expect(ok.status).toBe(200);
      const fresh = cookieOf(ok, 'alarina_session')!;
      expect(fresh).toBeDefined();
      expect(fresh).not.toBe(old);
      await before.get('/auth/me').expect(401);
      await api(ctx, fresh).put('/admin/pauses/MESSAGING', { paused: false }).expect(200);
    });

    it('needs a signed-in session', async () => {
      await ctx.http().post('/api/v1/auth/reauth').set(H).send({ password: PASSWORD }).expect(401);
    });
  });

  describe('with code sign-in off (the default)', () => {
    let off: TestContext;
    beforeAll(async () => {
      process.env.EMAIL_CODE_SIGN_IN = 'false';
      off = await createTestApp();
      process.env.EMAIL_CODE_SIGN_IN = 'true';
    });
    afterAll(async () => {
      await off.app.close();
    });

    const verify = (email: string, extra: Record<string, unknown> = {}) =>
      off
        .http()
        .post('/api/v1/auth/otp/verify')
        .set(H)
        .send({ email, code: emailCodeFrom(off, email), acceptTerms: true, confirmAdult: true, ...extra });

    it('a code alone never signs in or creates an account, whether or not the address exists', async () => {
      await off.http().post('/api/v1/auth/otp/request').set(H).send({ email: EMAIL }).expect(202);
      const fresh = await verify(EMAIL);
      expect(fresh.status).toBe(403);
      expect(fresh.body.code).toBe('PASSWORD_REQUIRED');
      expect(await off.prisma.user.count()).toBe(0);

      await verify(EMAIL, { newPassword: PASSWORD }).expect(200);
      await off.http().post('/api/v1/auth/otp/request').set(H).send({ email: EMAIL }).expect(202);
      const known = await verify(EMAIL);
      expect(known.status).toBe(403);
      expect(known.body.message).toBe(fresh.body.message);
      expect(known.body.code).toBe(fresh.body.code);
      expect(cookieOf(known, 'alarina_session')).toBeUndefined();
    });

    it('creating an account needs a password; then email and password sign in', async () => {
      await off.http().post('/api/v1/auth/otp/request').set(H).send({ email: EMAIL }).expect(202);
      await verify(EMAIL, { newPassword: PASSWORD }).expect(200);
      await off.http().post('/api/v1/auth/password/sign-in').set(H).send({ email: EMAIL, password: PASSWORD }).expect(200);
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
