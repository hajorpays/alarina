import { createHash, randomBytes } from 'node:crypto';
import { CLIENT_HEADER, CLIENT_HEADER_VALUE, CLIENT_HEADER_VALUE_NATIVE } from '@alarina/shared';
import { MockGoogleProvider } from '../src/auth/google/mock-google.provider';
import { createTestApp, resetDb, type TestContext } from './helpers';

const NATIVE = { [CLIENT_HEADER]: CLIENT_HEADER_VALUE_NATIVE, 'Content-Type': 'application/json' };
const RETURN = 'alarina://google-auth';
const WEB = { [CLIENT_HEADER]: CLIENT_HEADER_VALUE, 'Content-Type': 'application/json' };
const WEB_RETURN = 'http://localhost:3000/sign-in';

function cookieOf(res: { headers: Record<string, unknown> }, name: string): string | undefined {
  const all = ([] as string[]).concat((res.headers['set-cookie'] as string[] | undefined) ?? []);
  return all.find((c) => c.startsWith(`${name}=`))?.split(';')[0];
}

describe('"Continue with Google" in the native app (ADR 0029)', () => {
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

  /** Runs the browser part of the flow; returns the app's verifier and the return URL. */
  async function google(email: string, returnUrl = RETURN, client: 'native' | 'web' = 'native') {
    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const start = await ctx
      .http()
      .get('/api/v1/auth/google/start')
      .query({ client, return: returnUrl, challenge, device: 'Test phone' })
      .expect(302);
    const flow = cookieOf(start, 'alarina_google_flow')!;
    const to = new URL(start.headers.location as string);
    const code = MockGoogleProvider.code(email, to.searchParams.get('nonce')!);
    const cb = await ctx
      .http()
      .get(`/api/v1/auth/google/callback?code=${code}&state=${to.searchParams.get('state')}`)
      .set('Cookie', flow)
      .expect(302);
    expect(cookieOf(cb, 'alarina_session')).toBeUndefined();
    return { verifier, back: new URL(cb.headers.location as string) };
  }

  it('a new person consents in the app and gets a Bearer session; no token in any URL', async () => {
    const { verifier, back } = await google('amaka.app@example.com');
    expect(`${back.protocol}//${back.host}${back.pathname}`).toBe(RETURN);
    expect(back.searchParams.get('google')).toBe('pending');
    const handoff = back.searchParams.get('handoff')!;
    expect(await ctx.prisma.user.count()).toBe(0);

    // Without consent: refused, nothing created.
    const early = await ctx
      .http()
      .post('/api/v1/auth/google/native/complete')
      .set(NATIVE)
      .send({ handoff, verifier });
    expect(early.status).toBe(422);

    const done = await ctx
      .http()
      .post('/api/v1/auth/google/native/complete')
      .set(NATIVE)
      .send({ handoff, verifier, acceptTerms: true, confirmAdult: true, deviceLabel: 'Test phone' })
      .expect(200);
    expect(done.body.isNewAccount).toBe(true);
    expect(done.body.sessionToken).toMatch(/^[\w-]{20,}$/);
    expect(back.toString()).not.toContain(done.body.sessionToken);

    const me = await ctx
      .http()
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${done.body.sessionToken}`)
      .expect(200);
    expect(me.body.signInMethods.google).toBe(true);
  });

  it('a returning person exchanges the handoff for a session', async () => {
    const first = await google('amaka.app@example.com');
    await ctx
      .http()
      .post('/api/v1/auth/google/native/complete')
      .set(NATIVE)
      .send({
        handoff: first.back.searchParams.get('handoff'),
        verifier: first.verifier,
        acceptTerms: true,
        confirmAdult: true,
      })
      .expect(200);

    const { verifier, back } = await google('amaka.app@example.com');
    expect(back.searchParams.get('google')).toBe('ok');
    const res = await ctx
      .http()
      .post('/api/v1/auth/google/native/exchange')
      .set(NATIVE)
      .send({ handoff: back.searchParams.get('handoff'), verifier })
      .expect(200);
    await ctx
      .http()
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${res.body.sessionToken}`)
      .expect(200);
  });

  it('an intercepted handoff is useless without the verifier', async () => {
    const { back } = await google('amaka.app@example.com');
    const res = await ctx
      .http()
      .post('/api/v1/auth/google/native/complete')
      .set(NATIVE)
      .send({
        handoff: back.searchParams.get('handoff'),
        verifier: randomBytes(32).toString('base64url'),
        acceptTerms: true,
        confirmAdult: true,
      });
    expect(res.status).toBe(410);
    expect(await ctx.prisma.user.count()).toBe(0);
  });

  it('only returns to the app scheme, never to a website', async () => {
    const challenge = randomBytes(32).toString('base64url');
    await ctx
      .http()
      .get('/api/v1/auth/google/start')
      .query({ client: 'native', return: 'https://evil.example.com/x', challenge })
      .expect(400);
  });

  describe('the member app on the web', () => {
    it('returns to an allowed web origin; the swap sets the httpOnly cookie and no token is ever shown', async () => {
      await ctx.prisma.user.deleteMany();
      const first = await google('amaka.web@example.com', WEB_RETURN, 'web');
      expect(`${first.back.origin}${first.back.pathname}`).toBe(WEB_RETURN);
      expect(first.back.searchParams.get('google')).toBe('pending');
      const done = await ctx
        .http()
        .post('/api/v1/auth/google/native/complete')
        .set(WEB)
        .send({ handoff: first.back.searchParams.get('handoff'), verifier: first.verifier, acceptTerms: true, confirmAdult: true })
        .expect(200);
      expect(done.body.sessionToken).toBeUndefined();
      expect(cookieOf(done, 'alarina_session')).toBeDefined();

      // Signing in again: the swap sets the cookie, and the body carries no token.
      const again = await google('amaka.web@example.com', WEB_RETURN, 'web');
      expect(again.back.searchParams.get('google')).toBe('ok');
      const swap = await ctx
        .http()
        .post('/api/v1/auth/google/native/exchange')
        .set(WEB)
        .send({ handoff: again.back.searchParams.get('handoff'), verifier: again.verifier })
        .expect(200);
      expect(swap.body).toEqual({});
      const session = cookieOf(swap, 'alarina_session')!;
      expect(again.back.toString()).not.toContain(session.split('=')[1]);
      await ctx.http().get('/api/v1/auth/me').set(WEB).set('Cookie', session).expect(200);
    });

    it('refuses any web return that is not one of the allowed origins, or carries a query', async () => {
      const challenge = randomBytes(32).toString('base64url');
      for (const back of ['https://evil.example.com/sign-in', 'http://localhost:3000.evil.example.com/x', 'http://localhost:3000/sign-in?next=//evil.example.com', 'javascript:alert(1)']) {
        await ctx.http().get('/api/v1/auth/google/start').query({ client: 'web', return: back, challenge }).expect(400);
      }
    });
  });
});
