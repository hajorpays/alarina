import { MaintenanceService } from '../src/maintenance/maintenance.service';
import { MatchingService } from '../src/matching/matching.service';
import { NotificationsService } from '../src/notifications/notifications.service';
import { PausesService } from '../src/operations/pauses.service';
import { PrivacyService } from '../src/privacy/privacy.service';
import { api, codeFrom, createTestApp, H, resetDb, signInNamed, type TestContext } from './helpers';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 600 00${String(n).padStart(2, '0')}`,
  e164: `+23480360000${String(n).padStart(2, '0')}`,
  name,
});
const M = p(1, 'Bisola'); // member
const O = p(2, 'Ofure'); // operations admin
const S = p(3, 'Seun'); // support agent
const R = p(4, 'Ronke'); // safety reviewer who suspended
const R2 = p(5, 'Tobi'); // a second safety reviewer
const A = p(6, 'Ngozi'); // analyst / super admin
const DAY = 86_400_000;

type Api = ReturnType<typeof api>;
interface Ready {
  a: Api;
  id: string;
}

describe('Pilot operations (ADR 0020)', () => {
  let ctx: TestContext;
  let pauses: PausesService;

  beforeAll(async () => {
    ctx = await createTestApp();
    pauses = ctx.app.get(PausesService);
  });
  afterAll(async () => {
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
    pauses.clearCache();
  });

  const userId = async (who: Person) =>
    (await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: who.name } })).id;

  async function member(who: Person): Promise<Ready> {
    const cookie = await signInNamed(ctx, who.phone, who.e164, who.name);
    return { a: api(ctx, cookie), id: await userId(who) };
  }

  async function staff(who: Person, ...roles: string[]): Promise<Ready> {
    const m = await member(who);
    for (const role of roles) {
      await ctx.prisma.userRole.create({ data: { userId: m.id, role: role as never } });
    }
    return m;
  }

  /** Makes every live session of this person look older than the step-up window. */
  const ageSessions = (id: string, minutes: number) =>
    ctx.prisma.session.updateMany({
      where: { userId: id },
      data: { createdAt: new Date(Date.now() - minutes * 60_000) },
    });

  /** Attempts a sign-in; returns the raw response. */
  async function trySignIn(who: Person) {
    await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone: who.phone }).expect(202);
    return ctx
      .http()
      .post('/api/v1/auth/otp/verify')
      .set(H)
      .send({
        phone: who.phone,
        code: codeFrom(ctx, who.e164),
        acceptTerms: true,
        confirmAdult: true,
      });
  }

  // ─── Pause switches ─────────────────────────────────────────────────────────

  describe('pause switches', () => {
    it('only operations staff can see or change them', async () => {
      const m = await member(M);
      const s = await staff(S, 'SUPPORT_AGENT');
      await m.a.get('/admin/pauses').expect(403);
      await s.a.put('/admin/pauses/NOMINATIONS', { paused: true }).expect(403);
      const o = await staff(O, 'OPERATIONS_ADMIN');
      const list = (await o.a.get('/admin/pauses').expect(200)).body;
      expect(list).toHaveLength(5);
      expect(list.every((x: { paused: boolean }) => !x.paused)).toBe(true);
      await o.a.put('/admin/pauses/NOT_A_SURFACE', { paused: true }).expect(400);
    });

    it('the overview is totals only, for operations staff only, and is logged', async () => {
      const m = await member(M);
      const s = await staff(S, 'SUPPORT_AGENT');
      await m.a.get('/admin/overview').expect(403);
      await s.a.get('/admin/overview').expect(403);
      const o = await staff(O, 'OPERATIONS_ADMIN');
      const view = (await o.a.get('/admin/overview').expect(200)).body;
      expect(Object.keys(view).sort()).toEqual(['activity', 'checkedAt', 'pauses', 'people', 'queues']);
      expect(view.people.members).toBeGreaterThanOrEqual(1);
      expect(view.activity).toMatchObject({ circles: expect.any(Number), circlesThisWeek: expect.any(Number) });
      // Staff and the App Store review world are counted apart, never as members.
      await ctx.prisma.user.update({ where: { id: m.id }, data: { reviewDemo: true } });
      const after = (await o.a.get('/admin/overview').expect(200)).body;
      expect(after.people.members).toBe(view.people.members - 1);
      expect(after.people.reviewDemo).toBe(view.people.reviewDemo + 1);
      expect(view.people.staff).toBeGreaterThanOrEqual(2);
      await ctx.prisma.user.update({ where: { id: m.id }, data: { reviewDemo: false } });
      // Numbers only: no names or ids anywhere.
      const flat = JSON.stringify({ ...view, pauses: [] });
      expect(flat).not.toMatch(/Ngozi|Femi|[0-9a-f]{8}-[0-9a-f]{4}-/i);
      expect(await ctx.prisma.auditLog.count({ where: { actorUserId: o.id, action: 'admin.overview_viewed' } })).toBe(2);
    });

    it('pausing nominations refuses new ones with 503 until resumed, and is audited', async () => {
      const o = await staff(O, 'OPERATIONS_ADMIN');
      const m = await member(M);
      const body = {
        nomineeName: 'Femi',
        phone: '0803 600 0099',
        relationship: 'FRIEND',
        channel: 'WHATSAPP_LINK',
      };
      const after = (await o.a.put('/admin/pauses/NOMINATIONS', { paused: true }).expect(200)).body;
      expect(after.find((x: { surface: string }) => x.surface === 'NOMINATIONS').paused).toBe(true);
      const refused = await m.a.post('/nominations', body);
      expect(refused.status).toBe(503);
      expect(refused.body.code).toBe('SERVICE_PAUSED');
      // Other surfaces keep working.
      await m.a.get('/nominations').expect(200);

      await o.a.put('/admin/pauses/NOMINATIONS', { paused: false }).expect(200);
      await m.a.post('/nominations', body).expect(201);

      const logs = await ctx.prisma.auditLog.findMany({
        where: { actorUserId: o.id, action: { in: ['operations.paused', 'operations.resumed'] } },
        orderBy: { createdAt: 'asc' },
      });
      expect(logs.map((l) => l.action)).toEqual(['operations.paused', 'operations.resumed']);
      expect(logs[0]!.actorUserId).toBe(o.id);
    });

    it('pausing the matching engine skips discovery; pausing text alerts claims nothing', async () => {
      const o = await staff(O, 'OPERATIONS_ADMIN');
      await o.a.put('/admin/pauses/MATCHING_ENGINE', { paused: true }).expect(200);
      process.env.MATCHING_ALLOWED_PAIRINGS = 'WOMAN:MAN,MAN:WOMAN';
      try {
        const run = await ctx.app.get(MatchingService).tick();
        // With pairings configured the engine would otherwise run.
        expect(run).toMatchObject({ ran: false });
      } finally {
        process.env.MATCHING_ALLOWED_PAIRINGS = '';
      }

      const m = await member(M);
      await ctx.prisma.notification.create({
        data: {
          userId: m.id,
          kind: 'VERIFICATION_UPDATE',
          refId: m.id,
          dueAt: new Date(Date.now() - 60_000),
        },
      });
      await o.a.put('/admin/pauses/TEXT_ALERTS', { paused: true }).expect(200);
      const swept = await ctx.app.get(NotificationsService).sweep();
      expect(swept.claimed).toBe(0);
      expect((await ctx.prisma.notification.findFirstOrThrow()).status).toBe('PENDING');
    });
  });

  // ─── Step-up ────────────────────────────────────────────────────────────────

  describe('step-up for sensitive staff actions', () => {
    it('requires a recent sign-in; reading is unaffected', async () => {
      const o = await staff(O, 'OPERATIONS_ADMIN');
      await ageSessions(o.id, 31);
      await o.a.get('/admin/pauses').expect(200);
      const res = await o.a.put('/admin/pauses/MESSAGING', { paused: true });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('REAUTH_REQUIRED');
      expect(await pauses.isPaused('MESSAGING')).toBe(false);

      // Signing in again satisfies it.
      const fresh = api(ctx, await signInNamed(ctx, O.phone, O.e164, O.name));
      await fresh.put('/admin/pauses/MESSAGING', { paused: true }).expect(200);
    });

    it('applies to role grants and removals', async () => {
      const admin = await staff(A, 'SUPER_ADMIN');
      const m = await member(M);
      await ageSessions(admin.id, 45);
      const grant = await admin.a.post(`/admin/users/${m.id}/roles`, { role: 'ANALYST' });
      expect(grant.body.code).toBe('REAUTH_REQUIRED');
      const removal = await admin.a.del(`/admin/users/${m.id}/roles/MATCHMAKER`);
      expect(removal.body.code).toBe('REAUTH_REQUIRED');
      expect(await ctx.prisma.userRole.count({ where: { userId: m.id, role: 'ANALYST' } })).toBe(0);
    });
  });

  // ─── Support sign-out ───────────────────────────────────────────────────────

  describe('support sign-out', () => {
    it('signs a member out everywhere and answers the same for unknown numbers', async () => {
      const s = await staff(S, 'SUPPORT_AGENT');
      const m = await member(M);
      await signInNamed(ctx, M.phone, M.e164, M.name); // a second device
      expect(await ctx.prisma.session.count({ where: { userId: m.id, revokedAt: null } })).toBe(2);

      const known = await s.a
        .post('/admin/support/sign-out-everywhere', { phone: M.phone, reason: 'LOST_DEVICE' })
        .expect(202);
      const unknown = await s.a
        .post('/admin/support/sign-out-everywhere', {
          phone: '0803 600 0098',
          reason: 'LOST_DEVICE',
        })
        .expect(202);
      expect(unknown.body).toEqual(known.body);
      await m.a.get('/auth/me').expect(401);
      expect(await ctx.prisma.session.count({ where: { userId: m.id, revokedAt: null } })).toBe(0);

      const logs = await ctx.prisma.auditLog.findMany({
        where: { actorUserId: s.id, action: 'support.signed_out_everywhere' },
        orderBy: { createdAt: 'asc' },
      });
      expect(logs.map((l) => [l.targetType, l.targetId])).toEqual([
        ['user', m.id],
        ['none', null],
      ]);
      expect(logs[0]!.metadata).toMatchObject({ reason: 'LOST_DEVICE', sessionsRevoked: 2 });
      // The phone number is never written to the audit log.
      expect(JSON.stringify(logs.map((l) => l.metadata))).not.toContain('8036000');
    });

    it('is limited to support staff, needs a recent sign-in and never signs out the agent', async () => {
      const m = await member(M);
      await m.a
        .post('/admin/support/sign-out-everywhere', { phone: S.phone, reason: 'LOST_DEVICE' })
        .expect(403);
      const s = await staff(S, 'SUPPORT_AGENT');
      await s.a
        .post('/admin/support/sign-out-everywhere', { phone: S.phone, reason: 'LOST_DEVICE' })
        .expect(202);
      await s.a.get('/auth/me').expect(200);
      await s.a
        .post('/admin/support/sign-out-everywhere', { phone: M.phone, reason: 'NOT_A_REASON' })
        .expect(400);
      await ageSessions(s.id, 31);
      const stale = await s.a.post('/admin/support/sign-out-everywhere', {
        phone: M.phone,
        reason: 'LOST_DEVICE',
      });
      expect(stale.body.code).toBe('REAUTH_REQUIRED');
      await m.a.get('/auth/me').expect(200);
    });
  });

  // ─── Appeals ────────────────────────────────────────────────────────────────

  describe('appeals', () => {
    /** R suspends M (as the safety console would). */
    async function suspended() {
      const m = await member(M);
      const r = await staff(R, 'SAFETY_REVIEWER');
      await ctx.prisma.$transaction([
        ctx.prisma.user.update({ where: { id: m.id }, data: { status: 'SUSPENDED' } }),
        ctx.prisma.safetyIncident.create({
          data: {
            subjectUserId: m.id,
            action: 'SUSPENDED',
            reasonCode: 'HARASSMENT',
            reviewerId: r.id,
          },
        }),
      ]);
      await m.a.get('/auth/me').expect(401);
      return { m, r };
    }

    it('a suspended person who proves their phone can appeal once', async () => {
      await suspended();
      const res = await trySignIn(M);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('ACCOUNT_UNAVAILABLE');
      expect(res.headers['set-cookie']).toBeUndefined();
      const token = res.body.appealToken as string;
      expect(typeof token).toBe('string');

      const appeal = (details: string, t = token) =>
        ctx.http().post('/api/v1/appeals').set(H).send({ token: t, details });
      await appeal('too short').expect(400);
      await appeal('I think this was a misunderstanding about one message.').expect(201);
      const again = await appeal('I would like to add something else to my appeal.');
      expect(again.status).toBe(409);
      expect(again.body.code).toBe('ALREADY_APPEALED');

      // Later sign-ins show the status, with no new token.
      const later = await trySignIn(M);
      expect(later.body.appealToken).toBeUndefined();
      expect(later.body.appealStatus).toBe('RECEIVED');

      const stored = await ctx.prisma.safetyAppeal.findFirstOrThrow();
      expect(stored.detailsEncrypted).not.toContain('misunderstanding');
    });

    it('refuses forged or expired tokens, and gives none to people who are not suspended', async () => {
      const bad = await ctx
        .http()
        .post('/api/v1/appeals')
        .set(H)
        .send({ token: 'not-a-token', details: 'This is a long enough appeal text.' });
      expect(bad.status).toBe(422);
      expect(bad.body.code).toBe('APPEAL_UNAVAILABLE');

      const { m } = await suspended();
      const token = (await trySignIn(M)).body.appealToken as string;
      // Reinstated before the appeal is sent: the token no longer works.
      await ctx.prisma.user.update({ where: { id: m.id }, data: { status: 'ACTIVE' } });
      const stale = await ctx
        .http()
        .post('/api/v1/appeals')
        .set(H)
        .send({ token, details: 'This is a long enough appeal text.' });
      expect(stale.body.code).toBe('APPEAL_UNAVAILABLE');

      // A wrong code reveals nothing.
      await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone: M.phone });
      await ctx.prisma.user.update({ where: { id: m.id }, data: { status: 'SUSPENDED' } });
      const wrong = await ctx
        .http()
        .post('/api/v1/auth/otp/verify')
        .set(H)
        .send({ phone: M.phone, code: '000000' });
      expect(wrong.body.appealToken).toBeUndefined();
      expect(wrong.body.code).not.toBe('ACCOUNT_UNAVAILABLE');
    });

    it('a different reviewer decides; reversal reinstates and queues one discreet text', async () => {
      const { m, r } = await suspended();
      const token = (await trySignIn(M)).body.appealToken as string;
      await ctx
        .http()
        .post('/api/v1/appeals')
        .set(H)
        .send({ token, details: 'I think this was a misunderstanding about one message.' })
        .expect(201);

      const outsider = await member(p(7, 'Kemi'));
      await outsider.a.get('/admin/appeals').expect(403);

      const queue = (await r.a.get('/admin/appeals').expect(200)).body;
      expect(queue).toHaveLength(1);
      expect(queue[0]).toMatchObject({ action: 'SUSPENDED', status: 'RECEIVED' });
      expect(queue[0].subjectRef).not.toContain(m.id);
      expect(JSON.stringify(queue)).not.toContain(M.name);
      const self = await r.a.post(`/admin/appeals/${queue[0].id}/decide`, { decision: 'REVERSE' });
      expect(self.status).toBe(403);
      expect(self.body.code).toBe('SELF_REVIEW');

      const r2 = await staff(R2, 'SAFETY_REVIEWER');
      const decided = await r2.a
        .post(`/admin/appeals/${queue[0].id}/decide`, { decision: 'REVERSE' })
        .expect(200);
      expect(decided.body.status).toBe('DECISION_REVERSED');
      expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: m.id } })).status).toBe(
        'ACTIVE',
      );
      const n = await ctx.prisma.notification.findFirstOrThrow({ where: { userId: m.id } });
      expect(n.kind).toBe('APPEAL_DECIDED');
      await r2.a.post(`/admin/appeals/${queue[0].id}/decide`, { decision: 'KEEP' }).expect(409);
      expect(
        await ctx.prisma.auditLog.count({
          where: {
            actorUserId: r2.id,
            action: { in: ['safety.appeal_decided', 'safety.reinstated'] },
          },
        }),
      ).toBe(2);
      // They can sign in again.
      expect((await trySignIn(M)).status).toBe(200);
    });

    it('keeping the decision changes nothing and the person sees the outcome', async () => {
      const { m } = await suspended();
      const token = (await trySignIn(M)).body.appealToken as string;
      await ctx
        .http()
        .post('/api/v1/appeals')
        .set(H)
        .send({ token, details: 'I think this was a misunderstanding about one message.' })
        .expect(201);
      const r2 = await staff(R2, 'SAFETY_REVIEWER');
      const [item] = (await r2.a.get('/admin/appeals').expect(200)).body;
      await r2.a.post(`/admin/appeals/${item.id}/decide`, { decision: 'KEEP' }).expect(200);
      expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: m.id } })).status).toBe(
        'SUSPENDED',
      );
      expect(await ctx.prisma.notification.count({ where: { userId: m.id } })).toBe(0);
      const later = await trySignIn(M);
      expect(later.body).toMatchObject({
        code: 'ACCOUNT_UNAVAILABLE',
        appealStatus: 'DECISION_KEPT',
      });
      expect(later.body.appealToken).toBeUndefined();
    });
  });

  // ─── Feedback ───────────────────────────────────────────────────────────────

  describe('feedback', () => {
    it('takes a topic and a rating only, five a day, and reports suppressed totals', async () => {
      const m = await member(M);
      await m.a.post('/feedback', { topic: 'OVERALL', rating: 6 }).expect(400);
      await m.a.post('/feedback', { topic: 'NOPE', rating: 3 }).expect(400);
      await m.a.post('/feedback', { topic: 'OVERALL', rating: 4, text: 'x' }).expect(400);
      for (let i = 0; i < 5; i++) {
        await m.a.post('/feedback', { topic: 'INTRODUCTIONS', rating: 4 }).expect(204);
      }
      const limit = await m.a.post('/feedback', { topic: 'OVERALL', rating: 5 });
      expect(limit.status).toBe(429);
      expect(limit.body.code).toBe('FEEDBACK_LIMIT');

      const analyst = await staff(A, 'ANALYST');
      const r = (await analyst.a.get('/admin/analytics').expect(200)).body;
      expect(r.safety.userFeedback).toEqual({ status: 'OK', value: 5 });
      expect(r.safety.feedbackByRating).toBeDefined();
      expect(JSON.stringify(r.safety.feedbackByRating)).not.toContain(m.id);
    });

    it('is included in the copy of data and removed with the account', async () => {
      const m = await member(M);
      await m.a.post('/feedback', { topic: 'PRIVACY', rating: 5 }).expect(204);
      const privacy = ctx.app.get(PrivacyService);
      const copy = await privacy.exportData(m.id);
      expect(copy.feedback).toEqual([expect.objectContaining({ topic: 'PRIVACY', rating: 5 })]);
      await privacy.erase(m.id, 'member');
      expect(await ctx.prisma.feedback.count()).toBe(0);
    });

    it('is deleted after a year', async () => {
      const m = await member(M);
      await ctx.prisma.feedback.create({
        data: {
          userId: m.id,
          topic: 'OVERALL',
          rating: 3,
          createdAt: new Date(Date.now() - 366 * DAY),
        },
      });
      await ctx.prisma.feedback.create({ data: { userId: m.id, topic: 'OVERALL', rating: 4 } });
      const run = await ctx.app.get(MaintenanceService).run();
      expect(run.feedbackPurged).toBe(1);
      expect(await ctx.prisma.feedback.count()).toBe(1);
    });
  });

  // ─── Re-verification reminders ──────────────────────────────────────────────

  describe('re-verification reminders', () => {
    it('queues one reminder 30 days before expiry, never repeated, dropped once restarted', async () => {
      const m = await member(M);
      const record = await ctx.prisma.verificationRecord.create({
        data: {
          userId: m.id,
          provider: 'MOCK',
          providerRef: 'mock-reminder-1',
          status: 'VERIFIED',
          completedAt: new Date(Date.now() - 300 * DAY),
          startedAt: new Date(Date.now() - 300 * DAY),
          expiresAt: new Date(Date.now() + 10 * DAY),
        },
      });
      await ctx.prisma.verificationRecord.create({
        data: {
          userId: (await member(p(8, 'Kunle'))).id,
          provider: 'MOCK',
          providerRef: 'mock-reminder-2',
          status: 'VERIFIED',
          completedAt: new Date(),
          expiresAt: new Date(Date.now() + 200 * DAY),
        },
      });
      const maintenance = ctx.app.get(MaintenanceService);
      expect((await maintenance.run()).verificationRemindersQueued).toBe(1);
      expect((await maintenance.run()).verificationRemindersQueued).toBe(0);
      const n = await ctx.prisma.notification.findFirstOrThrow();
      expect(n).toMatchObject({ userId: m.id, kind: 'VERIFICATION_EXPIRING', refId: record.id });

      // Starting again makes it irrelevant: the sweep closes it without a text.
      await ctx.prisma.verificationRecord.create({
        data: {
          userId: m.id,
          provider: 'MOCK',
          providerRef: 'mock-reminder-3',
          expiresAt: new Date(Date.now() + DAY),
        },
      });
      await ctx.prisma.notification.update({
        where: { id: n.id },
        data: { dueAt: new Date(Date.now() - 60_000) },
      });
      await ctx.prisma.session.updateMany({ data: { lastSeenAt: new Date(Date.now() - DAY) } });
      await ctx.app.get(NotificationsService).sweep();
      const closed = await ctx.prisma.notification.findUniqueOrThrow({ where: { id: n.id } });
      expect(closed).toMatchObject({ status: 'SKIPPED', outcome: 'NOT_RELEVANT' });
    });
  });
});
