import { randomBytes } from 'node:crypto';
import { CLIENT_HEADER, CLIENT_HEADER_VALUE_NATIVE } from '@alarina/shared';
import { MockAppleProvider } from '../src/auth/apple/mock-apple.provider';
import { createTestApp, resetDb, signInByEmail, type TestContext } from './helpers';

const NATIVE = { [CLIENT_HEADER]: CLIENT_HEADER_VALUE_NATIVE, 'Content-Type': 'application/json' };

describe('Sign in with Apple in the native app (ADR 0035)', () => {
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

  /** What the phone sends after Apple's sheet: a token bound to the hash of a fresh nonce. */
  function apple(sub: string, email?: string | null, nonceForToken?: string) {
    const nonce = randomBytes(24).toString('base64url');
    const identityToken = MockAppleProvider.token({ sub, email, rawNonce: nonceForToken ?? nonce });
    return ctx.http().post('/api/v1/auth/apple/native').set(NATIVE).send({ identityToken, nonce, deviceLabel: 'Test iPhone' });
  }

  it('is offered by the channels endpoint', async () => {
    const res = await ctx.http().get('/api/v1/auth/channels').expect(200);
    expect(res.body.apple).toBe(true);
  });

  it('a new person consents, gets a Bearer session, and signs in again without an email', async () => {
    const first = await apple('apple-sub-1', 'relay123@privaterelay.appleid.com').expect(200);
    expect(first.body.status).toBe('pending');
    expect(first.body.emailMasked).not.toContain('relay123');
    expect(await ctx.prisma.user.count()).toBe(0);

    const early = await ctx.http().post('/api/v1/auth/apple/native/complete').set(NATIVE).send({ pendingToken: first.body.pendingToken });
    expect(early.status).toBe(422);
    expect(await ctx.prisma.user.count()).toBe(0);

    const done = await ctx
      .http()
      .post('/api/v1/auth/apple/native/complete')
      .set(NATIVE)
      .send({ pendingToken: first.body.pendingToken, acceptTerms: true, confirmAdult: true })
      .expect(200);
    expect(done.body.isNewAccount).toBe(true);
    const me = await ctx.http().get('/api/v1/auth/me').set('Authorization', `Bearer ${done.body.sessionToken}`).expect(200);
    expect(me.body.signInMethods.apple).toBe(true);
    expect(me.body.signInMethods.google).toBe(false);

    // Apple often leaves the email out after the first time: the linked id is enough.
    const again = await apple('apple-sub-1', null).expect(200);
    expect(again.body.status).toBe('ok');
    expect(again.body.sessionToken).toMatch(/^[\w-]{20,}$/);
    expect(await ctx.prisma.user.count()).toBe(1);

    // The pending token is single-use.
    const reuse = await ctx
      .http()
      .post('/api/v1/auth/apple/native/complete')
      .set(NATIVE)
      .send({ pendingToken: first.body.pendingToken, acceptTerms: true, confirmAdult: true });
    expect(reuse.status).toBe(410);
  });

  it('a token signs in only once: a replayed copy is refused', async () => {
    const nonce = randomBytes(24).toString('base64url');
    const identityToken = MockAppleProvider.token({ sub: 'apple-replay-1', email: 'replay@example.com', rawNonce: nonce });
    const send = () => ctx.http().post('/api/v1/auth/apple/native').set(NATIVE).send({ identityToken, nonce, deviceLabel: 'Test iPhone' });
    await send().expect(200);
    const again = await send().expect(401);
    expect(again.body.code).toBe('APPLE_SIGN_IN_FAILED');
  });

  it('links to an existing account with the same verified email', async () => {
    await signInByEmail(ctx, 'ngozi.apple@example.com');
    const res = await apple('apple-sub-2', 'ngozi.apple@example.com').expect(200);
    expect(res.body.status).toBe('ok');
    expect(await ctx.prisma.user.count()).toBe(1);
    const user = await ctx.prisma.user.findFirstOrThrow({ select: { appleSubHash: true } });
    expect(user.appleSubHash).toBeTruthy();
    expect(user.appleSubHash).not.toContain('apple-sub-2');
  });

  it('refuses an email already linked to a different Apple account', async () => {
    await signInByEmail(ctx, 'femi.apple@example.com');
    await apple('apple-sub-3', 'femi.apple@example.com').expect(200);
    const other = await apple('apple-sub-4', 'femi.apple@example.com');
    expect(other.status).toBe(409);
    expect(other.body.code).toBe('APPLE_ACCOUNT_CONFLICT');
  });

  it('rejects a token made for a different nonce (replay), and a new person with no email', async () => {
    const replay = await apple('apple-sub-5', 'x@example.com', 'a-different-nonce-entirely-000000');
    expect(replay.status).toBe(401);
    expect(replay.body.code).toBe('APPLE_SIGN_IN_FAILED');
    const noEmail = await apple('apple-sub-6', null);
    expect(noEmail.status).toBe(401);
    expect(await ctx.prisma.user.count()).toBe(0);
    expect(await ctx.prisma.pendingGoogleSignIn.count()).toBe(0);
  });
});
