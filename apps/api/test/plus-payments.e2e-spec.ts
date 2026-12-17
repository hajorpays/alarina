import { createHmac } from 'node:crypto';
import { CryptoService } from '../src/crypto/crypto.service';
import { PlusService } from '../src/plus/plus.service';
import { api, createTestApp, resetDb, signInByEmail, type TestContext } from './helpers';

// Fictional people and fictional keys. No network calls: Paystack's API is stubbed.
const DAY = 86_400_000;
type Api = ReturnType<typeof api>;
interface Who {
  a: Api;
  id: string;
  email: string;
}

async function member(ctx: TestContext, email: string): Promise<Who> {
  const cookie = await signInByEmail(ctx, email);
  const a = api(ctx, cookie);
  const id = (await a.get('/auth/me').expect(200)).body.id as string;
  return { a, id, email };
}

const near = (iso: string | null, ms: number) => {
  expect(iso).not.toBeNull();
  expect(Math.abs(new Date(iso!).getTime() - ms)).toBeLessThan(60_000);
};

/** MyAlárinà Plus purchases with the development mock (ADR 0065 §7). */
describe('Plus payments: development mock', () => {
  let ctx: TestContext;
  jest.setTimeout(180_000);

  beforeAll(async () => {
    process.env.PAYMENT_PROVIDER = 'mock';
    delete process.env.REVENUECAT_WEBHOOK_SECRET;
    ctx = await createTestApp();
  });
  afterAll(async () => {
    delete process.env.PAYMENT_PROVIDER;
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
  });

  it('grants straight away, idempotently, and GET /plus shows it', async () => {
    const w = await member(ctx, 'adaeze.mock@example.com');
    expect((await w.a.get('/plus').expect(200)).body).toMatchObject({ plus: false, source: null });
    const res = (await w.a.post('/plus/checkout', { plan: 'weekly' }).expect(200)).body;
    expect(res.url).toBeNull();
    expect(res.reference).toMatch(/^plus_[0-9a-f]{24}$/);
    const s = (await w.a.get('/plus').expect(200)).body;
    expect(s).toMatchObject({ plus: true, source: 'MOCK', renews: false });
    near(s.endsAt, Date.now() + 7 * DAY);
    const again = (await w.a.post('/plus/verify', { reference: res.reference }).expect(200)).body;
    expect(again.endsAt).toBe(s.endsAt);
    expect(await ctx.prisma.entitlement.count({ where: { userId: w.id } })).toBe(1);
  });

  it('refuses unknown plans and references, and keeps the provider webhooks closed', async () => {
    const w = await member(ctx, 'bisi.mock@example.com');
    await w.a.post('/plus/checkout', { plan: 'yearly' }).expect(400);
    await w.a.post('/plus/verify', { reference: 'not-ours' }).expect(400);
    await w.a.post('/plus/verify', { reference: 'plus_0123456789abcdef01234567' }).expect(409);
    await ctx.http().post('/api/v1/plus/webhooks/paystack').send({ event: 'charge.success' }).expect(404);
    await ctx.http().post('/api/v1/plus/webhooks/revenuecat').set('Authorization', 'anything').send({}).expect(404);
  });

  it('founding members: everyone who joined before the cutoff, once, never staff or the review world', async () => {
    const a = await member(ctx, 'chioma.founder@example.com');
    const b = await member(ctx, 'dayo.founder@example.com');
    const staff = await member(ctx, 'staff.founder@example.com');
    await ctx.prisma.userRole.create({ data: { userId: staff.id, role: 'SUPPORT_AGENT' } });
    const crypto = ctx.app.get(CryptoService);
    const demo = await ctx.prisma.user.create({
      data: { emailHash: crypto.lookupHash('review.demo@example.com'), emailEncrypted: crypto.encrypt('review.demo@example.com'), ageConfirmedAt: new Date(), reviewDemo: true },
    });
    const plus = ctx.app.get(PlusService);
    const cutoff = new Date(Date.now() + 1000);
    expect(await plus.grantFounding(cutoff)).toBe(2);
    expect(await plus.grantFounding(cutoff)).toBe(0);
    const rows = await ctx.prisma.entitlement.findMany({ where: { source: 'FOUNDING' }, select: { userId: true } });
    expect(rows.map((r) => r.userId).sort()).toEqual([a.id, b.id].sort());
    expect(await ctx.prisma.entitlement.count({ where: { userId: { in: [staff.id, demo.id] } } })).toBe(0);
    expect((await a.a.get('/plus').expect(200)).body).toMatchObject({ plus: true, source: 'FOUNDING' });
  });
});

/** Paystack (web) and RevenueCat (stores), with Paystack's API stubbed (ADR 0065 §7, ADR 0047 pattern). */
describe('Plus payments: Paystack and RevenueCat', () => {
  const SECRET = 'sk_test_fictional_paystack_key';
  const RC = 'rc_fictional_webhook_secret_123';
  const ENV = { PAYMENT_PROVIDER: 'paystack', PAYSTACK_SECRET_KEY: SECRET, REVENUECAT_WEBHOOK_SECRET: RC };
  let ctx: TestContext;
  let txs: Map<string, Record<string, unknown>>;
  let inits: { body: Record<string, unknown>; auth: string }[];
  const realFetch = global.fetch;
  jest.setTimeout(180_000);

  beforeAll(async () => {
    Object.assign(process.env, ENV);
    ctx = await createTestApp();
  });
  afterAll(async () => {
    for (const k of Object.keys(ENV)) delete process.env[k];
    global.fetch = realFetch;
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
    txs = new Map();
    inits = [];
    global.fetch = async (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : input.toString();
      if (!url.startsWith('https://api.paystack.co/')) return realFetch(input, init);
      const auth = (init?.headers as Record<string, string>).Authorization ?? '';
      if (auth !== `Bearer ${SECRET}`) return new Response(JSON.stringify({ status: false, message: 'Invalid key' }), { status: 401 });
      if (url === 'https://api.paystack.co/transaction/initialize') {
        const body = JSON.parse(init?.body as string) as Record<string, unknown>;
        inits.push({ body, auth });
        const ref = body.reference as string;
        // Paystack returns metadata as a JSON string on verify, so the stub does too.
        txs.set(ref, { reference: ref, status: 'abandoned', amount: Number(body.amount), requested_amount: Number(body.amount), currency: 'NGN', metadata: JSON.stringify(body.metadata) });
        return new Response(JSON.stringify({ status: true, message: 'Authorization URL created', data: { authorization_url: `https://checkout.paystack.com/${ref.slice(5, 15)}`, access_code: 'x', reference: ref } }));
      }
      const m = url.match(/^https:\/\/api\.paystack\.co\/transaction\/verify\/(.+)$/);
      const tx = m ? txs.get(decodeURIComponent(m[1]!)) : undefined;
      if (!tx) return new Response(JSON.stringify({ status: false, message: 'Transaction reference not found' }), { status: 400 });
      return new Response(JSON.stringify({ status: true, message: 'Verification successful', data: tx }));
    };
  });

  const pay = (ref: string, over: Record<string, unknown> = {}) => txs.set(ref, { ...txs.get(ref)!, status: 'success', ...over });
  const checkout = async (w: Who, plan = 'monthly') => (await w.a.post('/plus/checkout', { plan }).expect(200)).body as { url: string; reference: string };

  const hook = (body: unknown, key = SECRET) => {
    const raw = JSON.stringify(body);
    return ctx
      .http()
      .post('/api/v1/plus/webhooks/paystack')
      .set('Content-Type', 'application/json')
      .set('x-paystack-signature', createHmac('sha512', key).update(raw).digest('hex'))
      .send(raw);
  };
  const rc = (event: Record<string, unknown>, auth: string | null = RC) => {
    const r = ctx.http().post('/api/v1/plus/webhooks/revenuecat').set('Content-Type', 'application/json');
    return (auth === null ? r : r.set('Authorization', auth)).send({ api_version: '1.0', event });
  };

  it('checkout starts a Paystack payment in Naira for the member’s own email, and refuses without one', async () => {
    const w = await member(ctx, 'efe.pays@example.com');
    const res = await checkout(w);
    expect(res.url).toMatch(/^https:\/\/checkout\.paystack\.com\//);
    expect(inits).toHaveLength(1);
    expect(inits[0]!.body).toMatchObject({ email: 'efe.pays@example.com', amount: '450000', currency: 'NGN', reference: res.reference, callback_url: 'https://app.alarina.test/plus', metadata: { userId: w.id, plan: 'monthly' } });
    expect((await w.a.get('/plus').expect(200)).body.plus).toBe(false);

    await ctx.prisma.user.update({ where: { id: w.id }, data: { emailEncrypted: null } });
    expect((await w.a.post('/plus/checkout', { plan: 'weekly' }).expect(409)).body.code).toBe('NO_EMAIL');
  });

  it('verify grants once it’s paid, only to the payer, idempotently, and buying again extends it', async () => {
    const w = await member(ctx, 'funmi.pays@example.com');
    const other = await member(ctx, 'gbenga.pays@example.com');
    const { reference } = await checkout(w);
    await w.a.post('/plus/verify', { reference }).expect(409); // not paid yet
    pay(reference);
    await other.a.post('/plus/verify', { reference }).expect(409); // someone else's payment
    expect(await ctx.prisma.entitlement.count()).toBe(0);

    const s = (await w.a.post('/plus/verify', { reference }).expect(200)).body;
    expect(s).toMatchObject({ plus: true, source: 'PAYSTACK', renews: false });
    near(s.endsAt, Date.now() + 30 * DAY);
    expect((await w.a.post('/plus/verify', { reference }).expect(200)).body.endsAt).toBe(s.endsAt);
    await other.a.post('/plus/verify', { reference }).expect(409);
    expect((await other.a.get('/plus').expect(200)).body.plus).toBe(false);

    const second = await checkout(w, 'weekly');
    pay(second.reference);
    const ext = (await w.a.post('/plus/verify', { reference: second.reference }).expect(200)).body;
    near(ext.endsAt, new Date(s.endsAt as string).getTime() + 7 * DAY);
    expect((await w.a.get('/plus').expect(200)).body.endsAt).toBe(ext.endsAt);
    expect(await ctx.prisma.entitlement.count({ where: { userId: w.id } })).toBe(2);
  });

  it('refuses a payment for less than the plan, or not in Naira', async () => {
    const w = await member(ctx, 'hauwa.pays@example.com');
    const low = await checkout(w, 'quarterly');
    pay(low.reference, { amount: 100, requested_amount: 100 });
    await w.a.post('/plus/verify', { reference: low.reference }).expect(409);
    const usd = await checkout(w, 'weekly');
    pay(usd.reference, { currency: 'USD' });
    await w.a.post('/plus/verify', { reference: usd.reference }).expect(409);
    expect(await ctx.prisma.entitlement.count()).toBe(0);
    expect((await w.a.get('/plus').expect(200)).body.plus).toBe(false);
  });

  it('webhook: a bad signature is refused; a good one names the reference, which we fetch ourselves', async () => {
    const w = await member(ctx, 'ijeoma.pays@example.com');
    const { reference } = await checkout(w, 'weekly');
    await hook({ event: 'charge.success', data: { reference } }, 'sk_test_wrong_key').expect(401);
    await ctx.http().post('/api/v1/plus/webhooks/paystack').send({ event: 'charge.success', data: { reference } }).expect(401);

    // Signed, but Paystack itself doesn't say it's paid: nothing granted.
    await hook({ event: 'charge.success', data: { reference, status: 'success', amount: 150000 } }).expect(200);
    expect(await ctx.prisma.entitlement.count()).toBe(0);

    pay(reference);
    await hook({ event: 'charge.success', data: { reference } }).expect(200);
    await hook({ event: 'charge.success', data: { reference } }).expect(200);
    const s = (await w.a.get('/plus').expect(200)).body;
    expect(s).toMatchObject({ plus: true, source: 'PAYSTACK' });
    near(s.endsAt, Date.now() + 7 * DAY);
    // The app coming back afterwards changes nothing.
    expect((await w.a.post('/plus/verify', { reference }).expect(200)).body.endsAt).toBe(s.endsAt);
    expect(await ctx.prisma.entitlement.count()).toBe(1);
    await hook({ event: 'charge.success', data: { reference: 'plus_ffffffffffffffffffffffff' } }).expect(200);
  });

  it('RevenueCat: authenticated purchases grant; cancelling keeps Plus to the end; a refund ends it', async () => {
    const w = await member(ctx, 'jide.store@example.com');
    const end = Date.now() + 30 * DAY;
    const buy = { type: 'INITIAL_PURCHASE', app_user_id: w.id, original_app_user_id: w.id, store: 'APP_STORE', product_id: 'plus_monthly', transaction_id: '2000000111', purchased_at_ms: Date.now(), expiration_at_ms: end };
    await rc(buy, null).expect(401);
    await rc(buy, 'rc_wrong_secret_but_long_enough').expect(401);
    await rc({ ...buy, app_user_id: '$RCAnonymousID:abc', original_app_user_id: '$RCAnonymousID:abc' }).expect(200);
    expect(await ctx.prisma.entitlement.count()).toBe(0);

    await rc(buy).expect(200);
    await rc(buy).expect(200); // delivered twice
    let s = (await w.a.get('/plus').expect(200)).body;
    expect(s).toMatchObject({ plus: true, source: 'APP_STORE', renews: true });
    near(s.endsAt, end);
    expect(await ctx.prisma.entitlement.count()).toBe(1);

    await rc({ ...buy, type: 'CANCELLATION', cancel_reason: 'UNSUBSCRIBE' }).expect(200);
    s = (await w.a.get('/plus').expect(200)).body;
    expect(s).toMatchObject({ plus: true, renews: false });
    near(s.endsAt, end);
    await rc({ ...buy, type: 'UNCANCELLATION' }).expect(200);
    expect((await w.a.get('/plus').expect(200)).body).toMatchObject({ plus: true, renews: true });
    await rc({ ...buy, type: 'BILLING_ISSUE' }).expect(200);
    await rc({ ...buy, type: 'EXPIRATION' }).expect(200);
    expect((await w.a.get('/plus').expect(200)).body.plus).toBe(true);

    await rc({ ...buy, type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT' }).expect(200);
    expect((await w.a.get('/plus').expect(200)).body).toMatchObject({ plus: false, source: null });
    await rc({ ...buy, type: 'UNCANCELLATION' }).expect(200); // a refund stays refunded
    expect((await w.a.get('/plus').expect(200)).body.plus).toBe(false);

    // Google Play renewal: a new transaction, a new period. Bearer form of the secret works too.
    const end2 = Date.now() + 60 * DAY;
    await rc({ ...buy, type: 'RENEWAL', store: 'PLAY_STORE', transaction_id: 'GPA.3300-0000-0001', expiration_at_ms: end2 }, `Bearer ${RC}`).expect(200);
    s = (await w.a.get('/plus').expect(200)).body;
    expect(s).toMatchObject({ plus: true, source: 'PLAY_STORE', renews: true });
    near(s.endsAt, end2);
  });

  it('RevenueCat: someone else’s transaction is never moved or cancelled', async () => {
    const w = await member(ctx, 'kelechi.store@example.com');
    const x = await member(ctx, 'lola.store@example.com');
    const buy = { type: 'INITIAL_PURCHASE', app_user_id: w.id, store: 'APP_STORE', product_id: 'plus_weekly', transaction_id: '2000000222', purchased_at_ms: Date.now(), expiration_at_ms: Date.now() + 7 * DAY };
    await rc(buy).expect(200);
    await rc({ ...buy, app_user_id: x.id, type: 'RENEWAL' }).expect(200);
    await rc({ ...buy, app_user_id: x.id, type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT' }).expect(200);
    expect((await w.a.get('/plus').expect(200)).body.plus).toBe(true);
    expect((await x.a.get('/plus').expect(200)).body.plus).toBe(false);
  });
});
