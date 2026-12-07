import { createHmac } from 'node:crypto';
import { api, createTestApp, onboard, resetDb, signInNamed, type TestContext } from './helpers';

// Fictional person and Dojah's published sandbox NIN. No network calls: Dojah's API is stubbed.
const SECRET = 'test-dojah-webhook-secret';
const ENV = {
  VERIFICATION_PROVIDER: 'dojah',
  DOJAH_ENV: 'sandbox',
  DOJAH_APP_ID: 'test-app-id',
  DOJAH_PUBLIC_KEY: 'test_pk_public',
  DOJAH_SECRET_KEY: 'test_sk_secret',
  DOJAH_WIDGET_ID: 'test-widget-id',
  DOJAH_WEBHOOK_SECRET: SECRET,
};

/** Dojah ID check: launch page, authenticated webhook, results fetched with our key (ADR 0047). */
describe('Dojah identity verification', () => {
  let ctx: TestContext;
  let dojah: Map<string, unknown>;
  let calls: { url: string; headers: Record<string, string> }[];
  const realFetch = global.fetch;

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
    dojah = new Map();
    calls = [];
    global.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : input.toString();
      if (!url.startsWith('https://sandbox.dojah.io/')) return realFetch(input, init);
      calls.push({ url, headers: init?.headers as Record<string, string> });
      const ref = new URL(url).searchParams.get('reference_id')!;
      const body = dojah.get(ref);
      return new Response(JSON.stringify(body ?? { error: 'not found' }), { status: body ? 200 : 404 });
    });
  });

  async function member() {
    const cookie = await signInNamed(ctx, '0803 930 0001', '+2348039300001', 'Kemi');
    await onboard(ctx, cookie);
    const a = api(ctx, cookie);
    const dob = (await a.get('/participants/me').expect(200)).body.dateOfBirth as string;
    return { a, dob };
  }

  const result = (dob: string, over: Record<string, unknown> = {}) => ({
    entity: {
      verification_status: 'Completed',
      status: true,
      data: {
        government_data: { status: true, data: { nin: { entity: { nin: '70123456789', date_of_birth: dob } } } },
        selfie: { status: true },
      },
      ...over,
    },
  });

  const hook = (body: unknown, sign = SECRET) => {
    const raw = JSON.stringify(body);
    return ctx
      .http()
      .post('/api/v1/verification/dojah/webhook')
      .set('Content-Type', 'application/json')
      .set('x-dojah-signature', createHmac('sha256', sign).update(raw).digest('hex'))
      .send(raw);
  };

  it('starts on our launch page, which holds only public values and the reference', async () => {
    const { a } = await member();
    const started = (await a.post('/verification/start', { consent: true }).expect(200)).body;
    expect(started).toMatchObject({ status: 'PENDING', mock: false });
    const url = new URL(started.redirectUrl);
    // Built from our configured address, not the request's Host header.
    expect(url.origin).toBe('https://app.alarina.test');
    expect(url.pathname).toMatch(/^\/api\/v1\/verification\/dojah\/launch\/[0-9a-f-]{36}$/);

    const page = await ctx.http().get(url.pathname).expect(200);
    expect(page.headers['content-type']).toMatch(/html/);
    expect(page.headers['content-security-policy']).toContain('https://*.dojah.io');
    expect(page.text).toContain('https://widget.dojah.io/widget.js');
    expect(page.text).toContain('test_pk_public');
    expect(page.text).toContain('test-widget-id');
    expect(page.text).not.toContain('test_sk_secret');
    expect(page.text).not.toContain(SECRET);

    // Unknown or ended references show nothing about anyone.
    await ctx.http().get('/api/v1/verification/dojah/launch/00000000-0000-4000-8000-000000000000').expect(404);
    await ctx.http().get('/api/v1/verification/dojah/launch/not-a-uuid').expect(400);
  });

  it('a signed webhook makes us fetch the result with our key; the body itself is not trusted', async () => {
    const { a, dob } = await member();
    await a.post('/verification/start', { consent: true }).expect(200);
    const ref = (await ctx.prisma.verificationRecord.findFirstOrThrow()).providerRef;

    // Unsigned, wrongly signed: refused, nothing fetched.
    await ctx.http().post('/api/v1/verification/dojah/webhook').send({ reference_id: ref }).expect(401);
    await hook({ reference_id: ref }, 'wrong-secret').expect(401);
    expect(calls).toHaveLength(0);

    // Signed but Dojah has no result yet: still pending. A body claiming success changes nothing.
    await hook({ reference_id: ref, verification_status: 'Completed', status: true }).expect(200);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.headers).toMatchObject({ AppId: 'test-app-id', Authorization: 'test_sk_secret' });
    expect((await ctx.prisma.verificationRecord.findFirstOrThrow()).status).toBe('PENDING');

    dojah.set(ref, result(dob));
    await hook({ reference_id: ref }).expect(200);
    const rec = await ctx.prisma.verificationRecord.findFirstOrThrow();
    expect(rec).toMatchObject({ status: 'VERIFIED', provider: 'DOJAH', selfieVerified: true, dobMatches: true });
    expect((await a.get('/verification/status').expect(200)).body).toMatchObject({ status: 'VERIFIED', provider: 'DOJAH' });

    // Unknown references are answered the same way.
    await hook({ reference_id: '00000000-0000-4000-8000-000000000000' }).expect(200);
  });

  it('checking status collects a finished result without a webhook (local development)', async () => {
    const { a, dob } = await member();
    await a.post('/verification/start', { consent: true }).expect(200);
    const ref = (await ctx.prisma.verificationRecord.findFirstOrThrow()).providerRef;
    expect((await a.get('/verification/status').expect(200)).body.status).toBe('PENDING');
    dojah.set(ref, result(dob));
    // Polling is throttled per reference; a webhook skips that, a later status check would not.
    await new Promise((r) => setTimeout(r, 10_100));
    expect((await a.get('/verification/status').expect(200)).body.status).toBe('VERIFIED');
  }, 60_000);

  it('a mismatched date of birth or an unclear result goes to a reviewer', async () => {
    const { a } = await member();
    await a.post('/verification/start', { consent: true }).expect(200);
    const ref = (await ctx.prisma.verificationRecord.findFirstOrThrow()).providerRef;
    dojah.set(ref, result('1970-01-01'));
    await hook({ reference_id: ref }).expect(200);
    expect(await ctx.prisma.verificationRecord.findFirstOrThrow()).toMatchObject({
      status: 'REQUIRES_REVIEW',
      reviewReason: 'DOB_MISMATCH',
    });
  });

  it('a failed selfie is a failed attempt that can be retried', async () => {
    const { a, dob } = await member();
    await a.post('/verification/start', { consent: true }).expect(200);
    const ref = (await ctx.prisma.verificationRecord.findFirstOrThrow()).providerRef;
    dojah.set(ref, result(dob, { verification_status: 'Failed', status: false, data: { selfie: { status: false } } }));
    await hook({ reference_id: ref }).expect(200);
    const view = (await a.get('/verification/status').expect(200)).body;
    expect(view).toMatchObject({ status: 'FAILED', canStart: true });
  });
});
