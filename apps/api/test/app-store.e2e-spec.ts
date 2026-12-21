import { DELETE_ACCOUNT_CONFIRMATION } from '@alarina/shared';
import { AuthService } from '../src/auth/auth.service';
import { createTestApp, H, resetDb, signInByEmail, type TestContext } from './helpers';

const REVIEW = 'app.review@example.test';

/** App Store readiness: a sign-in Apple's reviewers can use, and Sign in with Apple revoked on deletion. */
describe('App Store', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    process.env.APP_REVIEW_EMAIL = REVIEW;
    process.env.APP_REVIEW_CODE = '246810';
    ctx = await createTestApp();
  });
  afterAll(async () => {
    delete process.env.APP_REVIEW_EMAIL;
    delete process.env.APP_REVIEW_CODE;
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
  });

  it('the review address signs in with its fixed code, nothing is emailed, and wrong codes still count', async () => {
    const http = () => ctx.http();
    await http().post('/api/v1/auth/otp/request').set(H).send({ email: 'App.Review@example.test' }).expect(202);
    expect(ctx.email.latestFor(REVIEW)).toBeUndefined();
    // A wrong code still counts as a failed attempt.
    await http().post('/api/v1/auth/otp/verify').set(H).send({ email: REVIEW, code: '111111', acceptTerms: true, confirmAdult: true }).expect(401);
    const ok = await http().post('/api/v1/auth/otp/verify').set(H).send({ email: REVIEW, code: '246810', acceptTerms: true, confirmAdult: true }).expect(200);
    expect(ok.headers['set-cookie']).toBeDefined();
    // Used once: the same code doesn't sign in again without a new request.
    await http().post('/api/v1/auth/otp/verify').set(H).send({ email: REVIEW, code: '246810', acceptTerms: true, confirmAdult: true }).expect(401);

    // Everyone else still gets a real, emailed code; the review code means nothing for them.
    await http().post('/api/v1/auth/otp/request').set(H).send({ email: 'someone@example.test' }).expect(202);
    expect(ctx.email.latestFor('someone@example.test')).toBeDefined();
    await http().post('/api/v1/auth/otp/verify').set(H).send({ email: 'someone@example.test', code: '246810', acceptTerms: true, confirmAdult: true }).expect(401);
  });

  it('reviewers are never locked out: no hourly or daily cap (nor resend wait), and a second request keeps the first code working', async () => {
    const http = () => ctx.http();
    // Back to back, well past the hourly cap, with no wait between them.
    for (let i = 0; i < 7; i++) {
      await http().post('/api/v1/auth/otp/request').set(H).send({ email: REVIEW }).expect(202);
    }
    // Two reviewers on two devices: both sign in with the same fixed code.
    await http().post('/api/v1/auth/otp/verify').set(H).send({ email: REVIEW, code: '246810', acceptTerms: true, confirmAdult: true }).expect(200);
    await http().post('/api/v1/auth/otp/verify').set(H).send({ email: REVIEW, code: '246810', acceptTerms: true, confirmAdult: true }).expect(200);

    // Everyone else keeps the hourly cap (5 in tests).
    for (let i = 0; i < 5; i++) {
      await http().post('/api/v1/auth/otp/request').set(H).send({ email: 'someone@example.test' }).expect(202);
    }
    await http().post('/api/v1/auth/otp/request').set(H).send({ email: 'someone@example.test' }).expect(429);
  });

  it('deleting an account forgets its Sign in with Apple token', async () => {
    const cookie = await signInByEmail(ctx, 'apple.person@example.test');
    const me = await ctx.prisma.user.findFirstOrThrow({ where: { status: 'ACTIVE' } });
    const subHash = ctx.app.get(AuthService).socialSubHash('APPLE', 'apple-sub-1');
    await ctx.prisma.user.update({ where: { id: me.id }, data: { appleSubHash: subHash } });
    await ctx.prisma.appleToken.create({ data: { subHash, refreshEncrypted: 'sealed' } });
    await ctx.http().post('/api/v1/privacy/delete-account').set(H).set('Cookie', cookie).send({ confirmation: DELETE_ACCOUNT_CONFIRMATION }).expect(204);
    expect(await ctx.prisma.appleToken.count()).toBe(0);
  });
});
