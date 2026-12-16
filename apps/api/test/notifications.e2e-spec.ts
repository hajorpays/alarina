import { nextLagosHour, notificationSmsText } from '@alarina/shared';
import { MaintenanceService } from '../src/maintenance/maintenance.service';
import { MatchingService } from '../src/matching/matching.service';
import { NotificationsService } from '../src/notifications/notifications.service';
import { PrivacyService } from '../src/privacy/privacy.service';
import { CryptoService } from '../src/crypto/crypto.service';
import { MockPushProvider } from '../src/push/mock-push.provider';
import { api, createTestApp, onboard, resetDb, signInNamed, type TestContext } from './helpers';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 500 00${String(n).padStart(2, '0')}`,
  e164: `+23480350000${String(n).padStart(2, '0')}`,
  name,
});
const B = p(1, 'Bisola');
const D = p(2, 'Dayo');
const MIN = 60_000;
const HOUR = 60 * MIN;
const TEXT = notificationSmsText('https://app.alarina.test');

type Api = ReturnType<typeof api>;
interface Ready {
  a: Api;
  id: string;
}

describe('Out-of-app nudges (ADR 0019)', () => {
  let ctx: TestContext;
  let engine: MatchingService;
  let notify: NotificationsService;

  beforeAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = 'WOMAN:MAN,MAN:WOMAN';
    process.env.NOTIFY_MAX_ATTEMPTS = '2';
    ctx = await createTestApp();
    engine = ctx.app.get(MatchingService);
    notify = ctx.app.get(NotificationsService);
  });
  afterAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = '';
    delete process.env.NOTIFY_MAX_ATTEMPTS;
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
  });

  /** A Lagos noon at least three hours away: every default delay has passed, no quiet hours. */
  const noon = () => nextLagosHour(new Date(Date.now() + 3 * HOUR), 12);
  const at = (base: Date, ms: number) => new Date(base.getTime() + ms);
  const textsTo = (who: Person) => ctx.sms.list().filter((m) => m.to === who.e164);

  const userId = async (who: Person) =>
    (await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: who.name } })).id;

  async function participant(who: Person, gender: 'WOMAN' | 'MAN'): Promise<Ready> {
    const cookie = await signInNamed(ctx, who.phone, who.e164, who.name);
    const a = api(ctx, cookie);
    await onboard(ctx, cookie);
    await a
      .patch('/participants/me/preferences', { partnerAreas: [], dealBreakers: [] })
      .expect(200);
    await a
      .patch('/participants/me/basics', {
        gender,
        seekingGender: gender === 'WOMAN' ? 'MAN' : 'WOMAN',
      })
      .expect(200);
    await a.post('/participants/me/activate').expect(200);
    await a.post('/verification/start', { consent: true }).expect(200);
    await a.post('/dev/verification/simulate', { outcome: 'MATCH' }).expect(200);
    await a.post('/matching/preferences', { action: 'OPT_IN' }).expect(200);
    return { a, id: await userId(who) };
  }

  /** B and D discovered, B says yes first, then D: the introduction is confirmed. */
  async function introduced() {
    const b = await participant(B, 'WOMAN');
    const d = await participant(D, 'MAN');
    expect((await engine.tick()).proposed).toBe(1);
    const [intro] = (await b.a.get('/introductions').expect(200)).body as { id: string }[];
    await b.a.get(`/introductions/${intro!.id}`).expect(200);
    await d.a.get(`/introductions/${intro!.id}`).expect(200);
    await b.a.post(`/introductions/${intro!.id}/approve`).expect(200);
    await d.a.post(`/introductions/${intro!.id}/approve`).expect(200);
    return { b, d, introId: intro!.id };
  }

  async function chatting() {
    const r = await introduced();
    const [conv] = (await r.b.a.get('/conversations').expect(200)).body as { id: string }[];
    await r.b.a.post(`/conversations/${conv!.id}/agree`).expect(200);
    await r.d.a.post(`/conversations/${conv!.id}/agree`).expect(200);
    // Start each message test from a clean outbox.
    await ctx.prisma.notification.deleteMany();
    ctx.sms.clear();
    return { ...r, convId: conv!.id };
  }

  /** Moves pending rows to a simulated moment, as if the event happened then. */
  const happenedAt = (when: Date) =>
    ctx.prisma.notification.updateMany({
      where: { status: 'PENDING' },
      data: { createdAt: when, dueAt: when },
    });

  const rows = () =>
    ctx.prisma.notification.findMany({
      orderBy: { createdAt: 'asc' },
      select: { userId: true, kind: true, status: true, outcome: true, refId: true },
    });

  // ─── Choices ──────────────────────────────────────────────────────────────

  it('preferences: defaults, update, validation and sign-in required', async () => {
    const b = await participant(B, 'WOMAN');
    expect((await b.a.get('/notifications/preferences').expect(200)).body).toEqual({
      introductions: true,
      messages: true,
      account: true,
      quietHours: true,
    });
    const next = { introductions: true, messages: false, account: false, quietHours: false };
    expect((await b.a.put('/notifications/preferences', next).expect(200)).body).toEqual(next);
    expect((await b.a.get('/notifications/preferences').expect(200)).body).toEqual(next);
    await b.a.put('/notifications/preferences', { ...next, messages: 'no' }).expect(400);
    await b.a.put('/notifications/preferences', { ...next, extra: true }).expect(400);
    await ctx.http().get('/api/v1/notifications/preferences').expect(401);
  });

  // ─── Introductions ────────────────────────────────────────────────────────

  it('one generic text when an introduction is confirmed; answered ones send nothing', async () => {
    const { b, d, introId } = await introduced();
    const list = await rows();
    expect(list).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId: b.id, kind: 'INTRODUCTION_WAITING', refId: introId }),
        expect.objectContaining({ userId: d.id, kind: 'INTRODUCTION_WAITING', refId: introId }),
        expect.objectContaining({ userId: b.id, kind: 'INTRODUCTION_CONFIRMED', refId: introId }),
        expect.objectContaining({ userId: b.id, kind: 'VERIFICATION_UPDATE' }),
      ]),
    );
    // D approved last, in the app: no "confirmed" nudge for D.
    expect(list.filter((n) => n.userId === d.id && n.kind === 'INTRODUCTION_CONFIRMED')).toEqual(
      [],
    );
    // The mock verification completes while they are in the app; leave those out of this test.
    await ctx.prisma.notification.deleteMany({ where: { kind: 'VERIFICATION_UPDATE' } });
    ctx.sms.clear();

    await notify.sweep(noon());
    const toB = textsTo(B);
    expect(toB).toHaveLength(1);
    expect(toB[0]!.body).toBe(TEXT);
    expect(toB[0]!.body).not.toContain(D.name);
    expect(textsTo(D)).toEqual([]); // both of D's are answered or superseded
    const after = await rows();
    expect(after.filter((n) => n.status === 'PENDING')).toEqual([]);
    expect(after.filter((n) => n.kind === 'INTRODUCTION_WAITING').map((n) => n.outcome)).toEqual([
      'NOT_RELEVANT',
      'NOT_RELEVANT',
    ]);
    expect(after.filter((n) => n.status === 'SENT')).toHaveLength(1);
  });

  it('a new introduction waiting for an answer is nudged; using the app first closes it as seen', async () => {
    const b = await participant(B, 'WOMAN');
    await participant(D, 'MAN');
    await engine.tick();
    await ctx.prisma.notification.deleteMany({ where: { kind: 'VERIFICATION_UPDATE' } });
    ctx.sms.clear();
    await happenedAt(at(noon(), -10 * MIN));
    // D opened the app afterwards; B did not.
    await ctx.prisma.session.updateMany({
      where: { userId: await userId(D) },
      data: { lastSeenAt: at(noon(), -5 * MIN) },
    });
    await ctx.prisma.session.updateMany({
      where: { userId: b.id },
      data: { lastSeenAt: at(noon(), -HOUR) },
    });
    await notify.sweep(noon());
    expect(textsTo(B)).toHaveLength(1);
    expect(textsTo(D)).toEqual([]);
    expect((await rows()).map((n) => n.outcome).sort()).toEqual(['SEEN', 'SENT']);
  });

  it('a recommendation to accept and a help request to a trusted matchmaker are nudged', async () => {
    const b = await participant(B, 'WOMAN');
    const invite = await b.a
      .post('/trusted-circle/invites', { permission: 'TRUSTED_MATCHMAKER' })
      .expect(201);
    const token = (invite.body.link as string).split('/t/')[1]!;
    const m = api(ctx, await signInNamed(ctx, D.phone, D.e164, 'Mojisola'));
    const mId = await userId({ ...D, name: 'Mojisola' });
    await m.post('/trusted-by/invites/accept', { token }).expect(200);
    const trustId = (await m.get('/trusted-by').expect(200)).body[0].id as string;
    await ctx.prisma.notification.deleteMany();

    const rec = await m.post('/recommendations', { trustId, relationship: 'FRIEND' }).expect(201);
    const circle = (await b.a.get('/trusted-circle').expect(200)).body.members as { id: string }[];
    await b.a.post('/network-referrals/requests', { memberId: circle[0]!.id }).expect(201);
    expect(await rows()).toEqual([
      expect.objectContaining({ userId: b.id, kind: 'RECOMMENDATION_WAITING', refId: rec.body.id }),
      expect.objectContaining({ userId: mId, kind: 'HELP_REQUESTED' }),
    ]);

    // B answers the recommendation first; only M's nudge is still worth sending.
    await b.a.post(`/recommendations/${rec.body.id}/accept`, { shareNote: false }).expect(200);
    await ctx.prisma.session.updateMany({ data: { lastSeenAt: new Date(Date.now() - HOUR) } });
    ctx.sms.clear();
    await notify.sweep(noon());
    expect(textsTo(B)).toEqual([]);
    expect(textsTo(D)).toHaveLength(1);
    expect((await rows()).map((n) => n.outcome)).toEqual(['NOT_RELEVANT', 'SENT']);
  });

  // ─── Messages ─────────────────────────────────────────────────────────────

  it('an unread message is nudged once; a later one waits for the spacing interval', async () => {
    const { d, convId } = await chatting();
    const t0 = noon();
    await d.a.post(`/conversations/${convId}/messages`, { text: 'Hello' }).expect(201);
    await d.a.post(`/conversations/${convId}/messages`, { text: 'Again' }).expect(201);
    expect(await ctx.prisma.notification.count()).toBe(1); // one pending per conversation
    await happenedAt(t0);
    await notify.sweep(t0);
    expect(textsTo(B)).toHaveLength(1);

    await d.a.post(`/conversations/${convId}/messages`, { text: 'Third' }).expect(201);
    await happenedAt(at(t0, 10 * MIN));
    expect((await notify.sweep(at(t0, 10 * MIN))).deferred).toBe(1);
    expect(textsTo(B)).toHaveLength(1);
    const deferred = await ctx.prisma.notification.findFirstOrThrow({
      where: { status: 'PENDING' },
    });
    expect(deferred.dueAt.toISOString()).toBe(at(t0, 120 * MIN).toISOString());
    await notify.sweep(at(t0, 120 * MIN));
    expect(textsTo(B)).toHaveLength(2);
    expect(textsTo(D)).toEqual([]);
  });

  it('members with an email get the nudge by email, never by text (ADR 0023)', async () => {
    const { b, d, convId } = await chatting();
    const address = 'bisi.test@example.com';
    const crypto = ctx.app.get(CryptoService);
    await ctx.prisma.user.update({
      where: { id: b.id },
      data: {
        emailHash: crypto.lookupHash(address),
        emailEncrypted: crypto.encrypt(address),
        emailVerifiedAt: new Date(),
      },
    });
    const t0 = noon();
    await d.a.post(`/conversations/${convId}/messages`, { text: 'Hello' }).expect(201);
    await happenedAt(t0);
    await notify.sweep(t0);
    expect(textsTo(B)).toEqual([]);
    const mail = ctx.email.latestFor(address)!;
    expect(mail.subject).toBe('You have an update on MyAlárinà');
    expect(mail.tag).toBe('update');
    expect(`${mail.subject} ${mail.text}`.toLowerCase()).not.toMatch(
      /dating|match|love|message from|introduc|hello/,
    );
  });

  it('reading the message before the nudge is due sends nothing', async () => {
    const { b, d, convId } = await chatting();
    await d.a.post(`/conversations/${convId}/messages`, { text: 'Hello' }).expect(201);
    await b.a.get(`/conversations/${convId}/messages`).expect(200);
    await notify.sweep(noon());
    expect(textsTo(B)).toEqual([]);
    expect((await rows())[0]!.outcome).toBe('NOT_RELEVANT');
  });

  it('a nudge already sent after the event covers it (coalesced)', async () => {
    const { b, d, convId, introId } = await chatting();
    const t0 = noon();
    await d.a.post(`/conversations/${convId}/messages`, { text: 'Hello' }).expect(201);
    await happenedAt(at(t0, -5 * MIN));
    // Another event for B, due earlier and sent first.
    await ctx.prisma.notification.create({
      data: {
        userId: b.id,
        kind: 'INTRODUCTION_CONFIRMED',
        refId: introId,
        dueAt: at(t0, -6 * MIN),
        createdAt: at(t0, -6 * MIN),
      },
    });
    await notify.sweep(t0);
    expect(textsTo(B)).toHaveLength(1);
    expect((await rows()).map((n) => n.outcome).sort()).toEqual(['COALESCED', 'SENT']);
  });

  it('quiet hours hold texts until 07:00 Lagos unless turned off', async () => {
    const { b, d, convId } = await chatting();
    const night = nextLagosHour(new Date(Date.now() + 3 * HOUR), 23);
    await d.a.post(`/conversations/${convId}/messages`, { text: 'Late' }).expect(201);
    await happenedAt(night);
    await notify.sweep(night);
    expect(textsTo(B)).toEqual([]);
    const held = await ctx.prisma.notification.findFirstOrThrow({ where: { status: 'PENDING' } });
    expect(held.dueAt.toISOString()).toBe(nextLagosHour(night, 7).toISOString());

    await b.a
      .put('/notifications/preferences', {
        introductions: true,
        messages: true,
        account: true,
        quietHours: false,
      })
      .expect(200);
    await ctx.prisma.notification.updateMany({ data: { dueAt: night } });
    await notify.sweep(night);
    expect(textsTo(B)).toHaveLength(1);
  });

  it('at most three texts a Lagos day', async () => {
    const { d, convId } = await chatting();
    const morning = nextLagosHour(new Date(Date.now() + 3 * HOUR), 7);
    for (let i = 0; i < 4; i++) {
      const t = at(morning, i * 121 * MIN);
      await d.a.post(`/conversations/${convId}/messages`, { text: `Note ${i}` }).expect(201);
      await happenedAt(t);
      await notify.sweep(t);
    }
    expect(textsTo(B)).toHaveLength(3);
    const held = await ctx.prisma.notification.findFirstOrThrow({ where: { status: 'PENDING' } });
    expect(held.dueAt.toISOString()).toBe(nextLagosHour(at(morning, HOUR), 7).toISOString());
  });

  // ─── Choices, accounts and failures ───────────────────────────────────────

  it('respects opt-outs and closes nudges for suspended accounts', async () => {
    const { b, d, convId } = await chatting();
    await b.a
      .put('/notifications/preferences', {
        introductions: true,
        messages: false,
        account: true,
        quietHours: true,
      })
      .expect(200);
    await d.a.post(`/conversations/${convId}/messages`, { text: 'Hello' }).expect(201);
    await notify.sweep(noon());
    expect((await rows())[0]!.outcome).toBe('OPTED_OUT');

    await ctx.prisma.notification.deleteMany();
    await b.a.post(`/conversations/${convId}/messages`, { text: 'Back' }).expect(201);
    await ctx.prisma.user.update({ where: { id: d.id }, data: { status: 'SUSPENDED' } });
    await notify.sweep(noon());
    expect((await rows())[0]!.outcome).toBe('ACCOUNT_UNAVAILABLE');
    expect(ctx.sms.list()).toEqual([]);
  });

  it('never claims delivery that failed: retries, then fails visibly', async () => {
    const { d, convId } = await chatting();
    const t0 = noon();
    await d.a.post(`/conversations/${convId}/messages`, { text: 'Hello' }).expect(201);
    await happenedAt(t0);
    ctx.sms.simulateFailureOnce();
    expect((await notify.sweep(t0)).deferred).toBe(1);
    const retry = await ctx.prisma.notification.findFirstOrThrow();
    expect(retry).toMatchObject({ status: 'PENDING', attempts: 1, sentAt: null });
    ctx.sms.simulateFailureOnce();
    await notify.sweep(retry.dueAt);
    expect(await ctx.prisma.notification.findFirstOrThrow()).toMatchObject({
      status: 'FAILED',
      outcome: 'DELIVERY_FAILED',
      attempts: 2,
      sentAt: null,
    });
    expect(textsTo(B)).toEqual([]);
  });

  it('concurrent sweeps claim each nudge once', async () => {
    const { d, convId } = await chatting();
    await d.a.post(`/conversations/${convId}/messages`, { text: 'Hello' }).expect(201);
    const t = noon();
    const [x, y] = await Promise.all([notify.sweep(t), notify.sweep(t)]);
    expect(x.claimed + y.claimed).toBe(1);
    expect(textsTo(B)).toHaveLength(1);
  });

  // ─── Lifecycle ────────────────────────────────────────────────────────────

  it('deleting an account removes its nudges and choices; old closed rows are purged', async () => {
    const { b, d, convId } = await chatting();
    await b.a.put('/notifications/preferences', {
      introductions: false,
      messages: true,
      account: true,
      quietHours: true,
    });
    await d.a.post(`/conversations/${convId}/messages`, { text: 'Hello' }).expect(201);
    await ctx.app.get(PrivacyService).erase(b.id, 'restore_replay');
    expect(await ctx.prisma.notification.count({ where: { userId: b.id } })).toBe(0);
    expect(await ctx.prisma.notificationPreference.count({ where: { userId: b.id } })).toBe(0);

    await ctx.prisma.notification.create({
      data: {
        userId: d.id,
        kind: 'NEW_MESSAGE',
        refId: convId,
        status: 'SKIPPED',
        outcome: 'NOT_RELEVANT',
        dueAt: new Date(Date.now() - 100 * 86_400_000),
        closedAt: new Date(Date.now() - 91 * 86_400_000),
      },
    });
    const r = await ctx.app.get(MaintenanceService).run();
    expect(r.notificationsPurged).toBe(1);
  });

  // ─── Push to the native app (ADR 0026) ────────────────────────────────────

  describe('push nudges', () => {
    const TOKEN = 'ExponentPushToken[bisolaDevice0001xyz]';
    const pushes = () => ctx.app.get(MockPushProvider);
    beforeEach(() => pushes().clear());

    it('registering validates the token and needs sign-in', async () => {
      const b = await participant(B, 'WOMAN');
      await b.a.post('/notifications/push-devices', { token: 'not-a-token', platform: 'IOS' }).expect(400);
      await b.a.post('/notifications/push-devices', { token: TOKEN, platform: 'WINDOWS' }).expect(400);
      await b.a.post('/notifications/push-devices', { token: TOKEN, platform: 'IOS' }).expect(204);
      await b.a.post('/notifications/push-devices', { token: TOKEN, platform: 'IOS' }).expect(204);
      expect(await ctx.prisma.pushDevice.count()).toBe(1);
      const row = await ctx.prisma.pushDevice.findFirstOrThrow();
      expect(JSON.stringify(row)).not.toContain('bisolaDevice');
      await ctx
        .http()
        .post('/api/v1/notifications/push-devices')
        .set('x-alarina-client', 'native')
        .send({ token: TOKEN, platform: 'IOS' })
        .expect(401);
    });

    it('a registered phone gets one generic push instead of a text', async () => {
      const { b, d, convId } = await chatting();
      await b.a.post('/notifications/push-devices', { token: TOKEN, platform: 'ANDROID' }).expect(204);
      const t0 = noon();
      await d.a.post(`/conversations/${convId}/messages`, { text: 'Hello Bisola' }).expect(201);
      await happenedAt(t0);
      await notify.sweep(t0);
      expect(textsTo(B)).toEqual([]);
      const sent = pushes().list();
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ token: TOKEN, title: 'MyAlárinà', body: 'You have an update.' });
      expect(JSON.stringify(sent[0])).not.toMatch(/Dayo|Hello|match|introduc/i);
      expect((await rows()).filter((n) => n.status === 'SENT')).toHaveLength(1);
    });

    it('signing out stops pushes to that phone; the nudge falls back to text', async () => {
      const { b, d, convId } = await chatting();
      await b.a.post('/notifications/push-devices', { token: TOKEN, platform: 'IOS' }).expect(204);
      await b.a.post('/auth/logout').expect(204);
      expect(await ctx.prisma.pushDevice.count()).toBe(0);
      const t0 = noon();
      await d.a.post(`/conversations/${convId}/messages`, { text: 'Hi' }).expect(201);
      await happenedAt(t0);
      await notify.sweep(t0);
      expect(pushes().list()).toEqual([]);
      expect(textsTo(B)).toHaveLength(1);
    });

    it('unregistering, invalid tokens and provider failure all fall back without false claims', async () => {
      const { b, d, convId } = await chatting();
      await b.a.post('/notifications/push-devices', { token: TOKEN, platform: 'IOS' }).expect(204);
      await b.a.del('/notifications/push-devices/current').expect(204);
      expect(await ctx.prisma.pushDevice.count()).toBe(0);

      await b.a
        .post('/notifications/push-devices', { token: 'ExponentPushToken[InvalidOldToken000]', platform: 'IOS' })
        .expect(204);
      const t0 = noon();
      await d.a.post(`/conversations/${convId}/messages`, { text: 'Hi' }).expect(201);
      await happenedAt(t0);
      await notify.sweep(t0);
      expect(await ctx.prisma.pushDevice.count()).toBe(0); // the dead token is removed
      expect(textsTo(B)).toHaveLength(1);

      ctx.sms.clear();
      await ctx.prisma.notification.deleteMany();
      await b.a.post('/notifications/push-devices', { token: TOKEN, platform: 'IOS' }).expect(204);
      pushes().simulateFailureOnce();
      const t1 = at(t0, 3 * HOUR);
      await d.a.post(`/conversations/${convId}/messages`, { text: 'Again' }).expect(201);
      await happenedAt(t1);
      await notify.sweep(t1);
      expect(pushes().list()).toEqual([]);
      expect(textsTo(B)).toHaveLength(1);
    });
  });
});
