import { probeAsStranger } from './bola-probe';
import { DELETE_ACCOUNT_CONFIRMATION } from '@alarina/shared';
import { MaintenanceService } from '../src/maintenance/maintenance.service';
import { MatchingService } from '../src/matching/matching.service';
import { PrivacyService } from '../src/privacy/privacy.service';
import { api, createTestApp, resetDb, signIn, signInNamed, type TestContext } from './helpers';
import { onboard } from './helpers';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 600 00${String(n).padStart(2, '0')}`,
  e164: `+23480360000${String(n).padStart(2, '0')}`,
  name,
});
const B = p(1, 'Bisola');
const D = p(2, 'Dayo');
const F = p(3, 'Femi');
const R = p(4, 'Ronke'); // safety reviewer
const S = p(5, 'Seun'); // support agent
const O = p(6, 'Ofure'); // outsider / other admin
const DAY = 86_400_000;

type Api = ReturnType<typeof api>;
interface Ready {
  cookie: string;
  a: Api;
  id: string;
}

// The stranger probe at the end of some scenarios sends a few thousand requests.
jest.setTimeout(600_000);

describe('Communication and safety (Phase 6)', () => {
  let ctx: TestContext;
  let engine: MatchingService;
  let maintenance: MaintenanceService;

  beforeAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = 'WOMAN:MAN,MAN:WOMAN';
    ctx = await createTestApp();
    engine = ctx.app.get(MatchingService);
    maintenance = ctx.app.get(MaintenanceService);
  });
  afterAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = '';
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
  });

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
    return { cookie, a, id: await userId(who) };
  }

  async function staff(who: Person, role: string): Promise<Ready> {
    const cookie = await signInNamed(ctx, who.phone, who.e164, who.name);
    const id = await userId(who);
    await ctx.prisma.userRole.create({ data: { userId: id, role: role as never } });
    return { cookie, a: api(ctx, cookie), id };
  }

  /** B and D, discovered and mutually approved. Returns their introduction. */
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
    return { ...r, convId: conv!.id };
  }

  // ─── Messaging (CLAUDE.md §6.11, ADR 0010) ────────────────────────────────

  describe('messaging', () => {
    it('opens a conversation only after mutual approval', async () => {
      const b = await participant(B, 'WOMAN');
      const d = await participant(D, 'MAN');
      await engine.tick();
      const [intro] = (await b.a.get('/introductions').expect(200)).body as { id: string }[];
      await b.a.get(`/introductions/${intro!.id}`).expect(200);
      await b.a.post(`/introductions/${intro!.id}/approve`).expect(200);
      expect((await b.a.get('/conversations').expect(200)).body).toEqual([]);
      expect(await ctx.prisma.conversation.count()).toBe(0);

      await d.a.get(`/introductions/${intro!.id}`).expect(200);
      await d.a.post(`/introductions/${intro!.id}/approve`).expect(200);
      const list = (await b.a.get('/conversations').expect(200)).body;
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ name: D.name, state: 'OPEN', unread: 0 });
      const detail = await b.a.get(`/introductions/${intro!.id}`).expect(200);
      expect(detail.body.conversationId).toBe(list[0].id);
    });

    it('requires the separate MESSAGING consent before sending', async () => {
      const { b, d } = await introduced();
      const [conv] = (await b.a.get('/conversations').expect(200)).body;
      const view = await b.a.get(`/conversations/${conv.id}/messages`).expect(200);
      expect(view.body).toMatchObject({ messagingConsented: false, canSend: false });
      const blocked = await b.a.post(`/conversations/${conv.id}/messages`, { text: 'Hi' });
      expect(blocked.status).toBe(409);
      expect(blocked.body.code).toBe('CONSENT_REQUIRED');

      const agreed = await b.a.post(`/conversations/${conv.id}/agree`).expect(200);
      expect(agreed.body).toMatchObject({ messagingConsented: true, canSend: true });
      await b.a.post(`/conversations/${conv.id}/messages`, { text: 'Hi Dayo' }).expect(201);
      // D has not agreed yet but can read.
      const dView = await d.a.get(`/conversations/${conv.id}/messages`).expect(200);
      expect(dView.body.messages).toEqual([
        expect.objectContaining({ mine: false, text: 'Hi Dayo' }),
      ]);
      expect(dView.body.canSend).toBe(false);
    });

    it('sends, sanitises, counts unread and pages', async () => {
      const { b, d, convId } = await chatting();
      const sent = await b.a
        .post(`/conversations/${convId}/messages`, { text: '  Hello​‮ there\r\n  ' })
        .expect(201);
      expect(sent.body).toMatchObject({ mine: true, text: 'Hello there' });
      const empty = await b.a.post(`/conversations/${convId}/messages`, { text: '​   ' });
      expect(empty.status).toBe(422);
      const long = await b.a.post(`/conversations/${convId}/messages`, { text: 'x'.repeat(2001) });
      expect(long.status).toBe(422);

      expect((await d.a.get('/conversations').expect(200)).body[0].unread).toBe(1);
      await d.a.get(`/conversations/${convId}/messages`).expect(200);
      expect((await d.a.get('/conversations').expect(200)).body[0].unread).toBe(0);

      // Stored encrypted.
      const row = await ctx.prisma.message.findFirstOrThrow();
      expect(row.bodyEncrypted).not.toContain('Hello');

      // Paging: 60 messages → 50 newest, then the rest.
      const base = Date.now() - 1000 * 60;
      await ctx.prisma.message.createMany({
        data: Array.from({ length: 59 }, (_, i) => ({
          conversationId: convId,
          senderId: d.id,
          bodyEncrypted: row.bodyEncrypted,
          createdAt: new Date(base + i * 10),
        })),
      });
      const first = await b.a.get(`/conversations/${convId}/messages`).expect(200);
      expect(first.body.messages).toHaveLength(50);
      expect(first.body.olderCursor).toEqual(expect.any(String));
      const older = await b.a
        .get(`/conversations/${convId}/messages?before=${first.body.olderCursor}`)
        .expect(200);
      expect(older.body.messages).toHaveLength(10);
      expect(older.body.olderCursor).toBeNull();
      await b.a.get(`/conversations/${convId}/messages?before=nope`).expect(400);
    });

    it('shows a last-message preview and read ticks only to the two members', async () => {
      const { b, d, convId } = await chatting();
      await b.a.post(`/conversations/${convId}/messages`, { text: 'Hi Dayo' }).expect(201);
      // B's list: their own message, not read yet.
      expect((await b.a.get('/conversations').expect(200)).body[0].lastMessage).toEqual({ text: 'Hi Dayo', mine: true, read: false, kind: 'TEXT', deleted: false, senderName: null });
      // D's list: B's message, unread.
      const dList = (await d.a.get('/conversations').expect(200)).body[0];
      expect(dList).toMatchObject({ unread: 1, lastMessage: { text: 'Hi Dayo', mine: false, read: false } });
      // D opens the chat: B now sees it as read, in the list and in the conversation.
      await d.a.get(`/conversations/${convId}/messages`).expect(200);
      expect((await b.a.get('/conversations').expect(200)).body[0].lastMessage.read).toBe(true);
      const view = (await b.a.get(`/conversations/${convId}/messages`).expect(200)).body;
      expect(view.messages.at(-1)).toMatchObject({ mine: true, read: true });
      // D's own view never marks B's messages as "read" (that flag is only for your own).
      const dView = (await d.a.get(`/conversations/${convId}/messages`).expect(200)).body;
      expect(dView.messages.at(-1)).toMatchObject({ mine: false, read: false });
    });

    it('is invisible to non-members, matchmakers and administrators', async () => {
      const { convId, introId } = await chatting();
      const f = await participant(F, 'MAN');
      const admin = await staff(O, 'SUPER_ADMIN');
      await f.a.get(`/conversations/${convId}/messages`).expect(404);
      await f.a.post(`/conversations/${convId}/messages`, { text: 'hi' }).expect(404);
      await f.a.post(`/conversations/${convId}/agree`).expect(404);
      expect((await f.a.get('/conversations').expect(200)).body).toEqual([]);
      await f.a.get(`/introductions/${introId}`).expect(404);
      // A staff account can't reach member routes at all (ADR 0040).
      await admin.a.get(`/conversations/${convId}/messages`).expect(403);
      await admin.a.post(`/conversations/${convId}/messages`, { text: 'hi' }).expect(403);
      await admin.a.get('/conversations').expect(403);
      await admin.a.get(`/introductions/${introId}`).expect(403);
      const anon = await ctx.http().get(`/api/v1/conversations/${convId}/messages`);
      expect(anon.status).toBe(401);
    });

    it('a block makes it unavailable to both; stepping back ends it with history', async () => {
      const { b, d, convId, introId } = await chatting();
      await b.a.post(`/conversations/${convId}/messages`, { text: 'Hello' }).expect(201);
      await d.a.post(`/introductions/${introId}/block`).expect(204);
      const bView = await b.a.get(`/conversations/${convId}/messages`).expect(200);
      expect(bView.body).toMatchObject({ state: 'UNAVAILABLE', name: null, messages: [] });
      expect(bView.body.canSend).toBe(false);
      const send = await b.a.post(`/conversations/${convId}/messages`, { text: 'Still?' });
      expect(send.status).toBe(409);
      expect(send.body.code).toBe('CONVERSATION_CLOSED');
      // Both see the same neutral state — nothing reveals who blocked.
      const dView = await d.a.get(`/conversations/${convId}/messages`).expect(200);
      expect(dView.body.stateMessage).toBe(bView.body.stateMessage);
    });

    it('withdrawing an introduction ends the conversation but keeps history readable', async () => {
      const { b, d, convId, introId } = await chatting();
      await b.a.post(`/conversations/${convId}/messages`, { text: 'Hello' }).expect(201);
      await d.a.post(`/introductions/${introId}/withdraw`).expect(200);
      const view = await b.a.get(`/conversations/${convId}/messages`).expect(200);
      expect(view.body).toMatchObject({ state: 'ENDED', canSend: false });
      expect(view.body.messages).toHaveLength(1);
    });

    it('close-all ends every conversation', async () => {
      const { b, convId } = await chatting();
      const res = await b.a.post('/conversations/close-all').expect(200);
      expect(res.body.ended).toBe(1);
      const view = await b.a.get(`/conversations/${convId}/messages`).expect(200);
      expect(view.body.state).toBe('ENDED');
    });

    it('leaving matchmaking keeps confirmed conversations open', async () => {
      const { b, d, convId } = await chatting();
      await b.a.post('/participants/me/withdraw').expect(200);
      await d.a.post(`/conversations/${convId}/messages`, { text: 'Still here' }).expect(201);
      const view = await b.a.get(`/conversations/${convId}/messages`).expect(200);
      expect(view.body.state).toBe('OPEN');
    });

    it('withdrawing MESSAGING consent stops sending', async () => {
      const { b, convId } = await chatting();
      await b.a.post('/privacy/withdraw-consent', { type: 'MESSAGING' }).expect(200);
      const res = await b.a.post(`/conversations/${convId}/messages`, { text: 'Hi' });
      expect(res.body.code).toBe('CONSENT_REQUIRED');
      await b.a.post('/privacy/withdraw-consent', { type: 'ACCOUNT_REGISTRATION' }).expect(400);
    });
  });

  // ─── Reports ──────────────────────────────────────────────────────────────

  describe('reports', () => {
    it('copies shared evidence, optionally blocks, and tells the reporter only RECEIVED', async () => {
      const { b, d, convId, introId } = await chatting();
      await d.a.post(`/conversations/${convId}/messages`, { text: 'Rude message' }).expect(201);
      const before = await ctx.prisma.auditLog.count({ where: { action: 'report.created' } });
      const res = await b.a
        .post('/reports', {
          introductionId: introId,
          category: 'HARASSMENT',
          details: 'Unkind',
          block: true,
        })
        .expect(201);
      expect(res.body).toMatchObject({ category: 'HARASSMENT', status: 'RECEIVED' });
      expect(Object.keys(res.body).sort()).toEqual(['category', 'createdAt', 'id', 'status']);
      const row = await ctx.prisma.report.findFirstOrThrow();
      expect(row).toMatchObject({ reporterId: b.id, reportedUserId: d.id, evidenceCount: 1 });
      expect(row.evidenceEncrypted).not.toContain('Rude');
      expect(await ctx.prisma.auditLog.count({ where: { action: 'report.created' } })).toBe(
        before + 1,
      );
      // The block applied.
      expect((await d.a.get(`/conversations/${convId}/messages`).expect(200)).body.state).toBe(
        'UNAVAILABLE',
      );
      // The reported person learns nothing; the reporter sees their own receipt.
      expect((await d.a.get('/reports/mine').expect(200)).body).toEqual([]);
      expect((await b.a.get('/reports/mine').expect(200)).body).toHaveLength(1);
      // A stranger with every id in this world gets nothing (OWASP API1, ADR 0050).
      expect(await probeAsStranger(ctx)).toMatchObject({ hits: [], unchecked: [] });
    });

    it('only parties can report, and the daily limit applies', async () => {
      const { b, introId } = await introduced();
      const f = await participant(F, 'MAN');
      await f.a
        .post('/reports', { introductionId: introId, category: 'SCAM_OR_FRAUD' })
        .expect(404);
      for (let i = 0; i < 5; i++) {
        await b.a.post('/reports', { introductionId: introId, category: 'OTHER' }).expect(201);
      }
      const sixth = await b.a.post('/reports', { introductionId: introId, category: 'OTHER' });
      expect(sixth.status).toBe(429);
    });
  });

  // ─── Safety console ───────────────────────────────────────────────────────

  describe('safety review', () => {
    async function reported() {
      const r = await chatting();
      await r.d.a.post(`/conversations/${r.convId}/messages`, { text: 'Bad' }).expect(201);
      await r.b.a
        .post('/reports', { introductionId: r.introId, category: 'HARASSMENT', details: 'Bad' })
        .expect(201);
      const reportId = (await ctx.prisma.report.findFirstOrThrow()).id;
      return { ...r, reportId };
    }

    it('is limited to safety reviewers, pseudonymous, and opening needs an audited purpose', async () => {
      const { b, reportId } = await reported();
      const support = await staff(S, 'SUPPORT_AGENT');
      await support.a.get('/admin/reports').expect(403);
      await b.a.get('/admin/reports').expect(403);
      const rev = await staff(R, 'SAFETY_REVIEWER');
      const q = await rev.a.get('/admin/reports').expect(200);
      expect(q.body).toHaveLength(1);
      expect(q.body[0]).toMatchObject({ status: 'OPEN', evidenceMessages: 1, hasDetails: true });
      const text = JSON.stringify(q.body);
      expect(text).not.toContain(D.name);
      expect(text).not.toContain(B.name);
      expect(text).not.toContain('Bad');

      await rev.a.post(`/admin/reports/${reportId}/open`, {}).expect(400);
      const before = await ctx.prisma.auditLog.count({ where: { action: 'safety.case_opened' } });
      const c = await rev.a
        .post(`/admin/reports/${reportId}/open`, { purpose: 'INVESTIGATE_REPORT' })
        .expect(200);
      expect(c.body).toMatchObject({ status: 'IN_REVIEW', details: 'Bad' });
      expect(c.body.evidence).toEqual([expect.objectContaining({ from: 'REPORTED', text: 'Bad' })]);
      expect(JSON.stringify(c.body)).not.toContain(D.name);
      const logs = await ctx.prisma.auditLog.findMany({
        where: { action: 'safety.case_opened' },
        orderBy: { createdAt: 'desc' },
      });
      expect(logs.length).toBe(before + 1);
      expect(logs[0]!.metadata).toMatchObject({ purpose: 'INVESTIGATE_REPORT' });
    });

    it('blocks self-review', async () => {
      const { d, reportId } = await reported();
      await ctx.prisma.userRole.create({ data: { userId: d.id, role: 'SAFETY_REVIEWER' } });
      const res = await d.a.post(`/admin/reports/${reportId}/open`, {
        purpose: 'INVESTIGATE_REPORT',
      });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('SELF_REVIEW');
    });

    it('restricting removes someone from matching but keeps their conversations', async () => {
      const { b, d, convId, reportId } = await reported();
      const rev = await staff(R, 'SAFETY_REVIEWER');
      await rev.a
        .post(`/admin/reports/${reportId}/resolve`, {
          action: 'MATCHING_RESTRICTED',
          reasonCode: 'HARASSMENT',
        })
        .expect(200);
      const again = await rev.a.post(`/admin/reports/${reportId}/resolve`, {
        action: 'NO_ACTION',
        reasonCode: 'HARASSMENT',
      });
      expect(again.body.code).toBe('ALREADY_RESOLVED');
      expect(
        (await ctx.prisma.user.findUniqueOrThrow({ where: { id: d.id } })).matchingRestrictedAt,
      ).not.toBeNull();
      // A new compatible person is not matched with D.
      await participant(p(7, 'Funmi'), 'WOMAN');
      expect((await engine.tick()).proposed).toBe(0);
      await d.a.post(`/conversations/${convId}/messages`, { text: 'Sorry' }).expect(201);
      expect((await b.a.get('/reports/mine').expect(200)).body[0].status).toBe('REVIEWED');
    });

    it('suspending signs them out and makes conversations unavailable; reinstating lifts it', async () => {
      const { b, d, convId, reportId } = await reported();
      const rev = await staff(R, 'SAFETY_REVIEWER');
      const res = await rev.a
        .post(`/admin/reports/${reportId}/resolve`, {
          action: 'SUSPENDED',
          reasonCode: 'HARASSMENT',
          note: 'Repeated',
        })
        .expect(200);
      await d.a.get('/auth/me').expect(401);
      const view = await b.a.get(`/conversations/${convId}/messages`).expect(200);
      expect(view.body.state).toBe('UNAVAILABLE');
      const incident = await ctx.prisma.safetyIncident.findFirstOrThrow();
      expect(incident.noteEncrypted).not.toContain('Repeated');

      await b.a
        .post('/admin/safety/reinstate', {
          subjectRef: res.body.subjectRef,
          reasonCode: 'APPEAL_UPHELD',
        })
        .expect(403);
      await rev.a
        .post('/admin/safety/reinstate', {
          subjectRef: res.body.subjectRef,
          reasonCode: 'APPEAL_UPHELD',
        })
        .expect(204);
      expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: d.id } })).status).toBe(
        'ACTIVE',
      );
      // Closed conversations stay closed.
      expect((await b.a.get(`/conversations/${convId}/messages`).expect(200)).body.state).toBe(
        'UNAVAILABLE',
      );
    });

    it('legal hold is SUPER_ADMIN only and survives retention', async () => {
      const { reportId } = await reported();
      const rev = await staff(R, 'SAFETY_REVIEWER');
      await rev.a.post(`/admin/reports/${reportId}/legal-hold`, { hold: true }).expect(403);
      const sa = await staff(O, 'SUPER_ADMIN');
      await sa.a.post(`/admin/reports/${reportId}/legal-hold`, { hold: true }).expect(204);
      const later = new Date(Date.now() + 400 * DAY);
      expect((await maintenance.run(later)).reportContentPurged).toBe(0);
      // A future-dated run also purges today's sessions, so sign in again.
      const sa2 = api(ctx, await signIn(ctx, O.phone, O.e164));
      await sa2.post(`/admin/reports/${reportId}/legal-hold`, { hold: false }).expect(204);
      expect((await maintenance.run(later)).reportContentPurged).toBe(1);
      const row = await ctx.prisma.report.findFirstOrThrow();
      expect(row).toMatchObject({ detailsEncrypted: null, evidenceEncrypted: null });
    });
  });

  // ─── Privacy rights ───────────────────────────────────────────────────────

  describe('privacy rights', () => {
    it('exports my data, without reports made about me', async () => {
      const { b, d, convId, introId } = await chatting();
      await b.a.post(`/conversations/${convId}/messages`, { text: 'Hello from B' }).expect(201);
      await b.a
        .post('/reports', { introductionId: introId, category: 'OTHER', details: 'About D' })
        .expect(201);
      const res = await d.a.get('/privacy/export').expect(200);
      expect(res.headers['content-disposition']).toContain('attachment');
      expect(res.body.account).toMatchObject({ preferredName: D.name, phone: D.e164 });
      expect(res.body.conversations[0].messages).toEqual([
        expect.objectContaining({ from: 'them', text: 'Hello from B' }),
      ]);
      expect(JSON.stringify(res.body)).not.toContain('About D');
      const bExport = await b.a.get('/privacy/export').expect(200);
      expect(bExport.body.reportsYouMade).toHaveLength(1);
      const reqs = (await d.a.get('/privacy/requests').expect(200)).body;
      expect(reqs).toEqual([expect.objectContaining({ type: 'ACCESS', status: 'COMPLETED' })]);
    });

    it('correction requests go to support, who cannot handle their own', async () => {
      const b = await participant(B, 'WOMAN');
      await b.a
        .post('/privacy/requests', { type: 'CORRECTION', details: 'My name is spelt wrong' })
        .expect(201);
      await b.a.get('/admin/privacy-requests').expect(403);
      const rev = await staff(R, 'SAFETY_REVIEWER');
      await rev.a.get('/admin/privacy-requests').expect(403);
      const support = await staff(S, 'SUPPORT_AGENT');
      const list = (await support.a.get('/admin/privacy-requests').expect(200)).body;
      expect(list).toHaveLength(1);
      expect(list[0].requesterPhoneMasked).not.toContain('600 0001');
      await support.a
        .patch(`/admin/privacy-requests/${list[0].id}`, { status: 'COMPLETED', response: 'Done' })
        .expect(204);
      const mine = (await b.a.get('/privacy/requests').expect(200)).body;
      expect(mine[0]).toMatchObject({ status: 'COMPLETED' });

      // Support agent's own request.
      await support.a
        .post('/privacy/requests', { type: 'OBJECTION', details: 'Please stop X' })
        .expect(201);
      const own = (await support.a.get('/admin/privacy-requests').expect(200)).body;
      const res = await support.a.patch(`/admin/privacy-requests/${own[0].id}`, {
        status: 'IN_PROGRESS',
      });
      expect(res.status).toBe(403);
    });

    it('deletes the account after confirmation and a recent sign-in', async () => {
      const { b, d, convId } = await chatting();
      await d.a.post(`/conversations/${convId}/messages`, { text: 'From D' }).expect(201);
      await b.a.post(`/conversations/${convId}/messages`, { text: 'From B' }).expect(201);

      const wrong = await d.a.post('/privacy/delete-account', { confirmation: 'yes' });
      expect(wrong.body.code).toBe('CONFIRMATION_MISMATCH');
      await ctx.prisma.session.updateMany({
        where: { userId: d.id },
        data: { createdAt: new Date(Date.now() - 2 * 3_600_000) },
      });
      const stale = await d.a.post('/privacy/delete-account', {
        confirmation: DELETE_ACCOUNT_CONFIRMATION,
      });
      expect(stale.body.code).toBe('REAUTH_REQUIRED');
      const fresh = await signIn(ctx, D.phone, D.e164);
      await api(ctx, fresh)
        .post('/privacy/delete-account', { confirmation: DELETE_ACCOUNT_CONFIRMATION })
        .expect(204);
      await api(ctx, fresh).get('/auth/me').expect(401);

      const u = await ctx.prisma.user.findUniqueOrThrow({ where: { id: d.id } });
      expect(u).toMatchObject({ status: 'DELETED', preferredName: null });
      expect(u.phoneHash).toMatch(/^deleted:/);
      expect(await ctx.prisma.participantProfile.count({ where: { userId: d.id } })).toBe(0);
      expect(await ctx.prisma.message.count({ where: { senderId: d.id } })).toBe(0);
      const view = await b.a.get(`/conversations/${convId}/messages`).expect(200);
      expect(view.body).toMatchObject({ state: 'ENDED', name: null });
      expect(view.body.messages.map((m: { text: string }) => m.text)).toEqual(['From B']);

      // The number can register again as a brand-new account.
      const again = await signIn(ctx, D.phone, D.e164);
      const me = await api(ctx, again).get('/auth/me').expect(200);
      expect(me.body.id).not.toBe(d.id);
    });

    it('post-restore replay erases a resurrected account once, audited as system', async () => {
      const { b, d, convId } = await chatting();
      await d.a.post(`/conversations/${convId}/messages`, { text: 'From D' }).expect(201);
      const privacy = ctx.app.get(PrivacyService);

      // As if a backup from before D's deletion had been restored: D is still ACTIVE.
      expect(await privacy.erase(d.id, 'restore_replay')).toBe(true);
      expect(await privacy.erase(d.id, 'restore_replay')).toBe(false); // idempotent
      expect(await privacy.erase('00000000-0000-4000-8000-000000000000', 'restore_replay')).toBe(
        false,
      );

      const u = await ctx.prisma.user.findUniqueOrThrow({ where: { id: d.id } });
      expect(u).toMatchObject({ status: 'DELETED', preferredName: null });
      expect(await ctx.prisma.message.count({ where: { senderId: d.id } })).toBe(0);
      await d.a.get('/auth/me').expect(401);
      const view = await b.a.get(`/conversations/${convId}/messages`).expect(200);
      expect(view.body.state).toBe('ENDED');
      const logs = await ctx.prisma.auditLog.findMany({
        where: { action: 'account.deleted', targetId: d.id },
      });
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({ actorType: 'SYSTEM', actorUserId: null });
      expect(logs[0]?.metadata).toMatchObject({ source: 'restore_replay' });
    });
  });

  // ─── Retention ────────────────────────────────────────────────────────────

  describe('retention', () => {
    it('purges closed-conversation messages, privacy details and old tombstones', async () => {
      const { b, d, convId } = await chatting();
      await b.a.post(`/conversations/${convId}/messages`, { text: 'Hello' }).expect(201);
      await d.a
        .post('/privacy/requests', { type: 'CORRECTION', details: 'Fix my area' })
        .expect(201);
      await ctx.prisma.privacyRequest.updateMany({
        where: { type: 'CORRECTION' },
        data: { status: 'COMPLETED', completedAt: new Date() },
      });
      await b.a.post('/conversations/close-all').expect(200);
      expect(
        (await maintenance.run(new Date(Date.now() + 30 * DAY))).closedConversationMessagesPurged,
      ).toBe(0);
      expect(
        (await maintenance.run(new Date(Date.now() + 91 * DAY))).closedConversationMessagesPurged,
      ).toBe(1);
      expect((await maintenance.run(new Date(Date.now() + 91 * DAY))).privacyDetailsPurged).toBe(0); // already cleared by the previous run
      expect(
        (await ctx.prisma.privacyRequest.findFirstOrThrow({ where: { type: 'CORRECTION' } }))
          .detailsEncrypted,
      ).toBeNull();

      const fresh = await signIn(ctx, D.phone, D.e164);
      await api(ctx, fresh)
        .post('/privacy/delete-account', { confirmation: DELETE_ACCOUNT_CONFIRMATION })
        .expect(204);
      expect((await maintenance.run(new Date(Date.now() + 100 * DAY))).deletedAccountsPurged).toBe(
        0,
      );
      expect((await maintenance.run(new Date(Date.now() + 366 * DAY))).deletedAccountsPurged).toBe(
        1,
      );
      expect(await ctx.prisma.user.count({ where: { id: d.id } })).toBe(0);
    });
  });
});
