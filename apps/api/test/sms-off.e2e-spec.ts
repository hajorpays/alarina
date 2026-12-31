import { nextLagosHour } from '@alarina/shared';
import { CryptoService } from '../src/crypto/crypto.service';
import { NotificationsService } from '../src/notifications/notifications.service';
import { H, api, createTestApp, resetDb, signInByEmail, type TestContext } from './helpers';

// All people, numbers and addresses are fictional.
const NOMINATOR = 'ngozi.sms-off@example.com';

describe('SMS switched off (ADR 0024)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    process.env.SMS_PROVIDER = 'none';
    ctx = await createTestApp();
  });
  afterAll(async () => {
    process.env.SMS_PROVIDER = 'mock';
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
  });

  it('tells the app that only email is available', async () => {
    const res = await ctx.http().get('/api/v1/auth/channels').set(H).expect(200);
    expect(res.body).toEqual({ email: true, sms: false, google: true, apple: true, plus: false });
  });

  it('refuses phone sign-in codes and sends nothing', async () => {
    const res = await ctx
      .http()
      .post('/api/v1/auth/otp/request')
      .set(H)
      .send({ phone: '0803 600 0001' })
      .expect(422);
    expect(res.body.code).toBe('SMS_UNAVAILABLE');
    expect(ctx.sms.list()).toHaveLength(0);
    expect(await ctx.prisma.otpChallenge.count()).toBe(0);
  });

  it('still signs people in by email', async () => {
    const cookie = await signInByEmail(ctx, NOMINATOR);
    const me = await api(ctx, cookie).get('/auth/me').expect(200);
    expect(me.body).toMatchObject({ phoneMasked: null, emailMasked: 'ng•••@example.com' });
  });

  it('refuses WhatsApp and SMS invitations but accepts email ones', async () => {
    const a = api(ctx, await signInByEmail(ctx, NOMINATOR));
    await a.patch('/auth/me', { preferredName: 'Ngozi' }).expect(200);
    const base = { nomineeName: 'Funmi', relationship: 'FRIEND' };

    for (const channel of ['WHATSAPP_LINK', 'SMS']) {
      const res = await a
        .post('/nominations', { ...base, channel, phone: '0803 600 0002' })
        .expect(422);
      expect(res.body.code).toBe('SMS_UNAVAILABLE');
    }
    expect(await ctx.prisma.nomination.count()).toBe(0);

    await a
      .post('/nominations', { ...base, channel: 'EMAIL', email: 'funmi.sms-off@example.com' })
      .expect(201);
    expect(ctx.sms.list()).toHaveLength(0);
  });

  it('closes a nudge for a phone-only account as undelivered, without texting', async () => {
    const crypto = ctx.app.get(CryptoService);
    const phone = '+2348036000003';
    const user = await ctx.prisma.user.create({
      data: {
        phoneHash: crypto.lookupHash(phone),
        phoneEncrypted: crypto.encrypt(phone),
        phoneVerifiedAt: new Date(),
        preferredName: 'Bayo',
      },
    });
    const record = await ctx.prisma.verificationRecord.create({
      data: {
        userId: user.id,
        provider: 'MOCK',
        providerRef: 'mock-sms-off-1',
        status: 'VERIFIED',
        completedAt: new Date(),
        expiresAt: new Date(Date.now() + 200 * 86_400_000),
      },
    });
    const t0 = nextLagosHour(new Date(Date.now() + 3 * 3_600_000), 12);
    await ctx.prisma.notification.create({
      data: {
        userId: user.id,
        kind: 'VERIFICATION_UPDATE',
        refId: record.id,
        dueAt: new Date(t0.getTime() - 60_000),
      },
    });

    await ctx.app.get(NotificationsService).sweep(t0);

    const n = await ctx.prisma.notification.findFirstOrThrow();
    expect(n).toMatchObject({ status: 'FAILED', outcome: 'DELIVERY_FAILED', sentAt: null });
    expect(ctx.sms.list()).toHaveLength(0);
  });
});
