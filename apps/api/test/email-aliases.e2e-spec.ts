import { createTestApp, H, resetDb, signInByEmail, type TestContext } from './helpers';
import { canonicalEmails } from '../src/auth/canonical-emails';
import { CryptoService } from '../src/crypto/crypto.service';
import { PrismaService } from '../src/prisma/prisma.service';

// Fictional addresses; tests always use the mock email provider.
const me = async (ctx: TestContext, cookie: string) =>
  (await ctx.http().get('/api/v1/auth/me').set(H).set('Cookie', cookie).expect(200)).body as { id: string };

/** One inbox, one account: "+tags" and Gmail dots don't make new accounts. */
describe('Email aliases', () => {
  let ctx: TestContext;
  let crypto: CryptoService;
  beforeAll(async () => {
    ctx = await createTestApp();
    crypto = ctx.app.get(CryptoService);
  });
  afterAll(async () => {
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
    ctx.email.clear();
  });

  it('signs every alias of one inbox in to the same account', async () => {
    const first = await me(ctx, await signInByEmail(ctx, 'kunle.bello@gmail.com'));
    for (const alias of ['k.unlebello@gmail.com', 'K.U.N.L.E.Bello@googlemail.com', 'KunleBello@Gmail.com']) {
      expect((await me(ctx, await signInByEmail(ctx, alias))).id).toBe(first.id);
    }
    expect(await ctx.prisma.user.count()).toBe(1);
    // The code went to the inbox's one address, not to the alias.
    expect(ctx.email.latestFor('kunlebello@gmail.com')).toBeDefined();
    expect(ctx.email.latestFor('kunle.bello@gmail.com')).toBeUndefined();
  });

  it('refuses a typed "+" or odd characters, to ask for a code and to use one, and sends nothing', async () => {
    await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ email: 'kunlebello@gmail.com' }).expect(202);
    const code = /\d{6}/.exec(ctx.email.latestFor('kunlebello@gmail.com')!.subject)![0];
    ctx.email.clear();
    for (const email of ['kunlebello+admin@gmail.com', 'ops+lagos@kunlebello.ng', 'kunle!bello@gmail.com', "kunle'bello@gmail.com", 'kunle..bello@kunlebello.ng', 'kúnlebello@gmail.com']) {
      const asked = await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ email }).expect(400);
      expect(asked.body.code).toBe('INVALID_EMAIL');
      const used = await ctx.http().post('/api/v1/auth/otp/verify').set(H).send({ email, code, acceptTerms: true, confirmAdult: true }).expect(400);
      expect(used.body.code).toBe('INVALID_EMAIL');
    }
    expect(ctx.email.latestFor('kunlebello@gmail.com')).toBeUndefined();
    expect(await ctx.prisma.user.count()).toBe(0);
  });

  it('codes sent to aliases all count against the one inbox', async () => {
    for (const alias of ['bisi.ade@gmail.com', 'bisiade@googlemail.com', 'b.isiade@gmail.com']) {
      await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ email: alias }).expect(202);
    }
    // The daily limit (OTP_MAX_PER_DAY) is kept per contact hash: all three are the same one.
    expect(await ctx.prisma.otpChallenge.count({ where: { contactHash: crypto.lookupHash('bisiade@gmail.com') } })).toBe(3);
    expect(await ctx.prisma.otpChallenge.count()).toBe(3);
  });

  it('rewrites older accounts to their inbox, and leaves two accounts on one inbox alone', async () => {
    const make = (email: string) =>
      ctx.prisma.user.create({ data: { emailHash: crypto.lookupHash(email), emailEncrypted: crypto.encrypt(email), emailVerifiedAt: new Date(), ageConfirmedAt: new Date() } });
    // Made before this rule: stored exactly as typed.
    const solo = await make('tobi.ojo+work@gmail.com');
    const base = await make('femi@gmail.com');
    const twin = await make('femi+admin@gmail.com');

    const prisma = ctx.app.get(PrismaService);
    expect(await canonicalEmails(prisma, crypto)).toMatchObject({ updated: 1, shared: 1, failed: 0 });
    const s = await ctx.prisma.user.findUniqueOrThrow({ where: { id: solo.id } });
    expect(crypto.decrypt(s.emailEncrypted!)).toBe('tobiojo@gmail.com');
    expect(s.emailHash).toBe(crypto.lookupHash('tobiojo@gmail.com'));
    // The pair is untouched; a person decides what to do with it.
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: twin.id } })).emailHash).toBe(twin.emailHash);
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: base.id } })).emailHash).toBe(base.emailHash);
    // Running it again changes nothing.
    expect(await canonicalEmails(prisma, crypto)).toMatchObject({ updated: 0, shared: 1, failed: 0 });
  });
});
