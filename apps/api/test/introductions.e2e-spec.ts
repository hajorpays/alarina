import { probeAsStranger } from './bola-probe';
import { CLOSED_MESSAGE } from '@alarina/shared';
import { MaintenanceService } from '../src/maintenance/maintenance.service';
import { MatchingService } from '../src/matching/matching.service';
import {
  api,
  codeFrom,
  createTestApp,
  dobForAge,
  H,
  onboard,
  resetDb,
  signInNamed,
  type TestContext,
} from './helpers';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 500 00${String(n).padStart(2, '0')}`,
  e164: `+23480350000${String(n).padStart(2, '0')}`,
  name,
});
const A = p(1, 'Adunni'); // matchmaker
const X = p(2, 'Xavier'); // unrelated matchmaker
const C = p(3, 'Chidi'); // matchmaker in another network
const E = p(4, 'Efe'); // a further matchmaker
const M = p(5, 'Morayo'); // matchmaker who knows both
const B = p(6, 'Bisola'); // participant (woman)
const D = p(7, 'Dayo'); // participant (man)
const F = p(8, 'Femi'); // another participant (man)
const O = p(9, 'Ofure'); // outsider

const OTHER_CIRCLE = 'Someone from another circle';

interface Ready {
  cookie: string;
  a: ReturnType<typeof api>;
  id: string;
}

// The stranger probe at the end of some scenarios sends a few thousand requests.
jest.setTimeout(600_000);

describe('Matching and introductions (Phase 5)', () => {
  let ctx: TestContext;
  let engine: MatchingService;

  beforeAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = 'WOMAN:MAN,MAN:WOMAN';
    ctx = await createTestApp();
    engine = ctx.app.get(MatchingService);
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

  /** Onboarded, verified and active; opted in to platform discovery unless told otherwise. */
  async function participant(
    who: Person,
    gender: 'WOMAN' | 'MAN',
    opts: { cookie?: string; optIn?: boolean } = {},
  ): Promise<Ready> {
    const cookie = opts.cookie ?? (await signInNamed(ctx, who.phone, who.e164, who.name));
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
    if (opts.optIn !== false)
      await a.post('/matching/preferences', { action: 'OPT_IN' }).expect(200);
    return { cookie, a, id: await userId(who) };
  }

  async function matchmaker(who: Person) {
    const cookie = await signInNamed(ctx, who.phone, who.e164, who.name);
    return { cookie, a: api(ctx, cookie) };
  }

  /** The participant makes the matchmaker part of their Trusted Circle. Returns the grant id. */
  async function trust(participant: Ready, mm: { a: ReturnType<typeof api> }, permission: string) {
    const inv = await participant.a.post('/trusted-circle/invites', { permission }).expect(201);
    const token = (inv.body.link as string).split('/t/')[1]!;
    await mm.a.post('/trusted-by/invites/accept', { token }).expect(200);
    const grant = await ctx.prisma.trustedCircleMember.findFirstOrThrow({
      where: { participantId: participant.id, status: 'ACTIVE' },
      orderBy: { createdAt: 'desc' },
    });
    return grant.id;
  }

  async function nominate(mm: { a: ReturnType<typeof api> }, who: Person) {
    const res = await mm.a
      .post('/nominations', {
        nomineeName: who.name,
        phone: who.phone,
        relationship: 'FRIEND',
        channel: 'WHATSAPP_LINK',
      })
      .expect(201);
    return {
      id: res.body.nomination.id as string,
      token: (res.body.share.link as string).split('/i/')[1]!,
    };
  }

  async function acceptInvitation(token: string, who: Person): Promise<string> {
    await ctx.http().post('/api/v1/invitations/accept/code').set(H).send({ token }).expect(202);
    const acc = await ctx
      .http()
      .post('/api/v1/invitations/accept')
      .set(H)
      .send({ token, code: codeFrom(ctx, who.e164), acceptTerms: true, confirmAdult: true })
      .expect(200);
    const cookie = ([] as string[]).concat(acc.headers['set-cookie'] ?? [])[0]!.split(';')[0]!;
    await api(ctx, cookie).patch('/auth/me', { preferredName: who.name }).expect(200);
    return cookie;
  }

  const intros = async (who: Ready) =>
    (await who.a.get('/introductions').expect(200)).body as {
      id: string;
      stage: string;
      source: string;
    }[];

  // ─── Platform discovery across unrelated networks (CLAUDE.md §6.10 C, §14 E2E 5–6) ──

  describe('platform-wide discovery', () => {
    it('finds B and D from unrelated nominations, with no referral between A and X', async () => {
      const a = await matchmaker(A);
      const x = await matchmaker(X);
      const nb = await nominate(a, B);
      const nd = await nominate(x, D);
      const b = await participant(B, 'WOMAN', { cookie: await acceptInvitation(nb.token, B) });
      const d = await participant(D, 'MAN', { cookie: await acceptInvitation(nd.token, D) });

      const run = await engine.tick();
      expect(run).toMatchObject({ ran: true, proposed: 1 });

      const [ib] = await intros(b);
      const [id] = await intros(d);
      expect(ib).toMatchObject({ stage: 'AWAITING_YOU', source: 'Suggested by MyAlárinà' });
      expect(id!.id).toBe(ib!.id);

      // Neither nominator is involved or told anything.
      expect((await a.a.get('/introduction-proposals').expect(200)).body).toEqual([]);
      expect((await x.a.get('/introduction-proposals').expect(200)).body).toEqual([]);
      const row = await ctx.prisma.introductionProposal.findUniqueOrThrow({
        where: { id: ib!.id },
        include: { facilitators: true, candidate: true },
      });
      expect(row).toMatchObject({ type: 'PLATFORM_DISCOVERED', engineVersion: 'rules-v2' });
      expect(row.facilitators).toEqual([]);
      const snapshot = JSON.stringify(row.candidate!.eligibility);
      expect(snapshot).not.toContain(dobForAge(31));
      expect(snapshot).not.toMatch(/WOMAN|YABA/);

      // Before mutual approval: anonymous preview only — no name, no nominator.
      const before = await b.a.get(`/introductions/${ib!.id}`).expect(200);
      const text = JSON.stringify(before.body.them);
      expect(text).not.toContain(D.name);
      expect(text).not.toContain(X.name);
      expect(before.body.them).toContainEqual({ label: 'Looking for', value: expect.any(String) });
      expect(before.body.reasons.length).toBeGreaterThan(0);
      expect(before.body.reasons.join(' ')).not.toMatch(/timing|family/i);
      expect(before.body.youShare.anonymousPreview).toBeDefined();

      await b.a.post(`/introductions/${ib!.id}/approve`).expect(200);
      expect((await intros(b))[0]!.stage).toBe('AWAITING_THEM');
      await d.a.get(`/introductions/${ib!.id}`).expect(200);
      const done = await d.a.post(`/introductions/${ib!.id}/approve`).expect(200);
      expect(done.body.stage).toBe('INTRODUCED');
      expect(done.body.them).toContainEqual({ label: 'First name', value: B.name });
      const bSees = await b.a.get(`/introductions/${ib!.id}`).expect(200);
      expect(bSees.body.them).toContainEqual({ label: 'First name', value: D.name });
      expect(JSON.stringify(bSees.body)).not.toContain(X.name);

      const events = await ctx.prisma.disclosureEvent.findMany({ where: { proposalId: ib!.id } });
      expect(events.map((e) => e.stage).sort()).toEqual(['MUTUAL', 'MUTUAL', 'PREVIEW', 'PREVIEW']);
      const consent = await ctx.prisma.consentRecord.count({
        where: { type: 'INTRODUCTION_DISCLOSURE', status: 'GRANTED' },
      });
      expect(consent).toBe(2);
    });

    it('considers only people who opted in, and stops when someone pauses or opts out', async () => {
      const b = await participant(B, 'WOMAN');
      const d = await participant(D, 'MAN', { optIn: false });
      expect((await engine.tick()).proposed).toBe(0);

      await d.a.post('/matching/preferences', { action: 'OPT_IN' }).expect(200);
      await b.a.post('/matching/preferences', { action: 'PAUSE', pauseDays: 7 }).expect(200);
      expect((await engine.tick()).proposed).toBe(0);

      await b.a.post('/matching/preferences', { action: 'RESUME' }).expect(200);
      expect((await engine.tick()).proposed).toBe(1);
      const [intro] = await intros(b);

      // Opting out closes platform suggestions not yet answered.
      await d.a.post('/matching/preferences', { action: 'OPT_OUT' }).expect(200);
      expect((await intros(b))[0]).toMatchObject({ id: intro!.id, stage: 'CLOSED' });
      const closed = await b.a.get(`/introductions/${intro!.id}`).expect(200);
      expect(closed.body).toMatchObject({ them: [], reasons: [], closedMessage: CLOSED_MESSAGE });
    });

    it('applies hard constraints: unverified, unavailable or incompatible people are never paired', async () => {
      const b = await participant(B, 'WOMAN');
      await participant(D, 'MAN');
      await b.a.patch('/participants/me/preferences', { ageMax: 30 }).expect(200);
      expect((await engine.tick()).proposed).toBe(0);

      await b.a.patch('/participants/me/preferences', { ageMax: 38 }).expect(200);
      await b.a
        .put('/participants/me/intention', {
          intention: 'SERIOUS_RELATIONSHIP',
          openToMarriage: true,
          marriageTimeline: 'WITHIN_2_4_YEARS',
          availableToMeet: false,
        })
        .expect(200);
      expect((await engine.tick()).proposed).toBe(0);
    });

    it('refuses to run until pairings are configured (ADR 0002)', async () => {
      process.env.MATCHING_ALLOWED_PAIRINGS = '';
      const plain = await createTestApp();
      try {
        const res = await plain.app.get(MatchingService).tick();
        expect(res).toMatchObject({ ran: false, reason: 'PAIRINGS_NOT_CONFIGURED', proposed: 0 });
      } finally {
        process.env.MATCHING_ALLOWED_PAIRINGS = 'WOMAN:MAN,MAN:WOMAN';
        await plain.app.close();
      }
    });
  });

  // ─── Declines, expiry, re-checks, blocking, withdrawal ─────────────────────

  describe('independent responses', () => {
    async function discovered() {
      const b = await participant(B, 'WOMAN');
      const d = await participant(D, 'MAN');
      await engine.tick();
      const [intro] = await intros(b);
      return { b, d, id: intro!.id };
    }

    it('a one-sided decline never reveals who declined, and the pair is never re-proposed', async () => {
      const { b, d, id } = await discovered();
      await d.a.post(`/introductions/${id}/approve`).expect(200);
      const declined = await b.a.post(`/introductions/${id}/decline`).expect(200);
      expect(declined.body).toMatchObject({ stage: 'CLOSED', closedMessage: CLOSED_MESSAGE });

      // D, who said yes, keeps seeing "waiting" until the window ends — a decline looks like silence.
      expect((await intros(d))[0]!.stage).toBe('AWAITING_THEM');
      await ctx.prisma.introductionProposal.update({
        where: { id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      const dView = await d.a.get(`/introductions/${id}`).expect(200);
      expect(dView.body).toMatchObject({
        stage: 'CLOSED',
        closedMessage: CLOSED_MESSAGE,
        them: [],
      });
      expect(JSON.stringify(dView.body)).not.toMatch(/declin/i);

      expect((await engine.tick()).proposed).toBe(0);
      expect(await ctx.prisma.introductionProposal.count()).toBe(1);
      await ctx.prisma.introductionProposal.update({
        where: { id },
        data: { closedAt: new Date(Date.now() - 31 * 86_400_000) },
      });
      await ctx.app.get(MaintenanceService).run();
      await b.a.post(`/introductions/${id}/approve`).expect(409);
    });

    it('expires unanswered introductions', async () => {
      const { b, id } = await discovered();
      await ctx.prisma.introductionProposal.update({
        where: { id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      expect((await engine.tick()).expired).toBe(1);
      expect((await intros(b))[0]!.stage).toBe('CLOSED');
      await b.a.post(`/introductions/${id}/approve`).expect(409);
    });

    it('re-checks everything before disclosing: a changed preference closes it quietly', async () => {
      const { b, d, id } = await discovered();
      await b.a.post(`/introductions/${id}/approve`).expect(200);
      await b.a.patch('/participants/me/preferences', { ageMax: 30 }).expect(200);
      const res = await d.a.post(`/introductions/${id}/approve`).expect(200);
      // D cannot tell what happened: it looks like waiting until the window ends.
      expect(res.body.stage).toBe('AWAITING_THEM');
      expect(JSON.stringify(res.body)).not.toContain(B.name);
      const row = await ctx.prisma.introductionProposal.findUniqueOrThrow({ where: { id } });
      expect(row.status).toBe('CANCELLED');
      expect(await ctx.prisma.disclosureEvent.count({ where: { stage: 'MUTUAL' } })).toBe(0);
    });

    it('cannot approve without being ready (e.g. no longer available)', async () => {
      const { b, id } = await discovered();
      await b.a
        .put('/participants/me/intention', {
          intention: 'SERIOUS_RELATIONSHIP',
          openToMarriage: true,
          marriageTimeline: 'WITHIN_2_4_YEARS',
          availableToMeet: false,
        })
        .expect(200);
      const res = await b.a.post(`/introductions/${id}/approve`).expect(409);
      expect(res.body.code).toBe('INTRODUCTION_NOT_READY');
    });

    it('blocking closes the introduction and the pair is never suggested again, even after unblocking', async () => {
      const { b, d, id } = await discovered();
      await b.a.post(`/introductions/${id}/block`).expect(204);
      expect((await intros(d))[0]!.stage).toBe('CLOSED');
      const blocks = (await b.a.get('/blocks').expect(200)).body as { id: string; label: string }[];
      expect(blocks).toEqual([
        {
          id: expect.any(String),
          label: 'Someone from a suggested introduction',
          createdAt: expect.any(String),
        },
      ]);
      expect((await d.a.get('/blocks').expect(200)).body).toEqual([]);
      await d.a.del(`/blocks/${blocks[0]!.id}`).expect(404);
      await b.a.del(`/blocks/${blocks[0]!.id}`).expect(204);
      expect((await engine.tick()).proposed).toBe(0);
    });

    it('withdrawing from matchmaking closes open introductions', async () => {
      const { b, d, id } = await discovered();
      await d.a.post('/participants/me/withdraw').expect(200);
      expect((await intros(b))[0]!.stage).toBe('CLOSED');
      const row = await ctx.prisma.introductionProposal.findUniqueOrThrow({ where: { id } });
      expect(row.status).toBe('CANCELLED');
    });

    it('either person can step back after being introduced', async () => {
      const { b, d, id } = await discovered();
      await b.a.post(`/introductions/${id}/approve`).expect(200);
      await d.a.post(`/introductions/${id}/approve`).expect(200);
      const res = await d.a.post(`/introductions/${id}/withdraw`).expect(200);
      expect(res.body.stage).toBe('CLOSED');
      expect((await intros(b))[0]!.stage).toBe('CLOSED');
    });

    it('is invisible to everyone else (IDOR)', async () => {
      const { id } = await discovered();
      const o = await participant(O, 'WOMAN', { optIn: false });
      await o.a.get(`/introductions/${id}`).expect(404);
      await o.a.post(`/introductions/${id}/approve`).expect(404);
      await o.a.post(`/introductions/${id}/decline`).expect(404);
      await o.a.post(`/introductions/${id}/block`).expect(404);
      expect(await intros(o)).toEqual([]);
    });
  });

  // ─── Direct friend-to-friend introductions (CLAUDE.md §6.10 A, §14 E2E 3) ──

  describe('direct introductions', () => {
    it('a matchmaker suggests two friends who trust them; each decides independently', async () => {
      const m = await matchmaker(M);
      const b = await participant(B, 'WOMAN', { optIn: false });
      const d = await participant(D, 'MAN', { optIn: false });
      await trust(b, m, 'MATCHMAKER');
      await trust(d, m, 'MATCHMAKER');

      const people = (await m.a.get('/introduction-proposals/people').expect(200)).body as {
        ref: string;
        name: string;
      }[];
      expect(people.map((x) => x.name).sort()).toEqual([B.name, D.name].sort());
      const refs = people.map((x) => x.ref);

      const same = await m.a
        .post('/introduction-proposals', { people: [refs[0], refs[0]] })
        .expect(422);
      expect(same.body.code).toBe('SAME_PERSON');

      const created = await m.a
        .post('/introduction-proposals', {
          people: refs,
          note: 'You both love long walks and good jollof.',
          showMyName: true,
        })
        .expect(201);
      expect(created.body).toMatchObject({
        type: 'DIRECT_INTRODUCTION',
        role: 'INITIATOR',
        status: 'IN_PROGRESS',
      });
      expect([...created.body.people].sort()).toEqual([B.name, D.name].sort());

      // Not opted in to platform discovery — friend introductions still work.
      const [ib] = await intros(b);
      expect(ib).toMatchObject({ stage: 'AWAITING_YOU', source: `Suggested by ${M.name}` });
      const detail = await b.a.get(`/introductions/${ib!.id}`).expect(200);
      expect(detail.body.friendNote).toBe('You both love long walks and good jollof.');
      expect(JSON.stringify(detail.body.them)).not.toContain(D.name);

      // The matchmaker cannot open, answer or see the introduction itself.
      await m.a.get(`/introductions/${ib!.id}`).expect(404);
      await m.a.post(`/introductions/${ib!.id}/approve`).expect(404);

      await d.a.post(`/introductions/${ib!.id}/approve`).expect(200);
      await b.a.post(`/introductions/${ib!.id}/decline`).expect(200);
      const list = (await m.a.get('/introduction-proposals').expect(200)).body;
      expect(list[0].status).toBe('CLOSED'); // never "declined", never by whom
      expect(JSON.stringify(list)).not.toMatch(/DECLINED|APPROVED/);
    });

    it('rejects people who are not on the matchmaker’s own list', async () => {
      const m = await matchmaker(M);
      const o = await matchmaker(O);
      const b = await participant(B, 'WOMAN');
      const d = await participant(D, 'MAN');
      await trust(b, m, 'MATCHMAKER');
      await trust(d, m, 'RECOMMENDER'); // recommending is not suggesting
      const people = (await m.a.get('/introduction-proposals/people').expect(200)).body;
      expect(people.map((x: { name: string }) => x.name)).toEqual([B.name]);
      const theirs = (await o.a.get('/introduction-proposals/people').expect(200)).body;
      expect(theirs).toEqual([]);
      const dGrant = await ctx.prisma.trustedCircleMember.findFirstOrThrow({
        where: { participantId: d.id },
      });
      await m.a
        .post('/introduction-proposals', { people: [people[0].ref, `trust:${dGrant.id}`] })
        .expect(422);
      await o.a
        .post('/introduction-proposals', { people: [people[0].ref, `trust:${dGrant.id}`] })
        .expect(422);
      await o.a.post(`/introduction-proposals/${dGrant.id}/withdraw`).expect(404);
    });

    it('cleans up: notes are purged after closing', async () => {
      const m = await matchmaker(M);
      const b = await participant(B, 'WOMAN', { optIn: false });
      const d = await participant(D, 'MAN', { optIn: false });
      await trust(b, m, 'MATCHMAKER');
      await trust(d, m, 'MATCHMAKER');
      const refs = (await m.a.get('/introduction-proposals/people').expect(200)).body.map(
        (x: { ref: string }) => x.ref,
      );
      await m.a
        .post('/introduction-proposals', { people: refs, note: 'A private note' })
        .expect(201);
      const long = new Date(Date.now() - 400 * 86_400_000);
      await ctx.prisma.introductionProposal.updateMany({
        data: { status: 'EXPIRED', closedAt: long, expiresAt: long },
      });
      await ctx.app.get(MaintenanceService).run();
      const p = await ctx.prisma.introductionProposal.findFirstOrThrow();
      expect(p.noteEncrypted).toBeNull();
    });

    it('only matches people already on the app: an invited friend is refused, joined or not (ADR 0043)', async () => {
      const m = await matchmaker(M);
      const b = await participant(B, 'WOMAN', { optIn: false });
      await trust(b, m, 'MATCHMAKER');
      const nd = await nominate(m, D);
      const people = (await m.a.get('/introduction-proposals/people').expect(200)).body as {
        ref: string;
        via: string;
        userId?: string;
      }[];
      // Still listed (to show greyed out), and never with an id that would show whether they joined.
      expect(people.find((x) => x.via === 'NOMINATION')!.userId).toBeUndefined();
      const refused = await m.a.post('/introduction-proposals', { people: people.map((x) => x.ref) }).expect(422);
      expect(refused.body.code).toBe('NOT_JOINED');
      // The same answer once they've joined: nothing is revealed.
      await participant(D, 'MAN', { cookie: await acceptInvitation(nd.token, D), optIn: false });
      const again = await m.a.post('/introduction-proposals', { people: people.map((x) => x.ref) }).expect(422);
      expect(again.body).toEqual(refused.body);
      expect(await ctx.prisma.introductionProposal.count()).toBe(0);
    });

    it('never proposes a pair twice: a second suggestion waits and the matchmaker learns nothing', async () => {
      const m = await matchmaker(M);
      const b = await participant(B, 'WOMAN');
      const d = await participant(D, 'MAN');
      await engine.tick(); // platform already proposed B and D
      await trust(b, m, 'MATCHMAKER');
      await trust(d, m, 'MATCHMAKER');
      const refs = (await m.a.get('/introduction-proposals/people').expect(200)).body.map(
        (x: { ref: string }) => x.ref,
      );
      const res = await m.a.post('/introduction-proposals', { people: refs }).expect(201);
      expect(res.body.status).toBe('IN_PROGRESS');
      expect(await intros(b)).toHaveLength(1);
    });

    it('limits daily suggestions', async () => {
      const m = await matchmaker(M);
      const b = await participant(B, 'WOMAN', { optIn: false });
      await trust(b, m, 'MATCHMAKER');
      for (const n of [D, F, O, X, E]) {
        const u = await participant(n, 'MAN', { optIn: false });
        await trust(u, m, 'MATCHMAKER');
      }
      const people = (await m.a.get('/introduction-proposals/people').expect(200)).body as {
        ref: string;
        userId: string;
      }[];
      const bRef = people.find((x) => x.userId === b.id)!.ref;
      const others = people.filter((x) => x.userId !== b.id);
      for (const o of others) {
        await m.a.post('/introduction-proposals', { people: [bRef, o.ref] }).expect(201);
      }
      const res = await m.a
        .post('/introduction-proposals', { people: [bRef, others[0]!.ref] })
        .expect(429);
      expect(res.body.code).toBe('SUGGESTION_LIMIT');
    });
  });

  // ─── Check-ins on past matches (ADR 0043) ──────────────────────────────────

  describe('check-ins', () => {
    const first = (p: Person) => p.name.split(' ')[0];

    async function suggested(answer: 'approve' | 'decline') {
      const m = await matchmaker(M);
      const b = await participant(B, 'WOMAN', { optIn: false });
      const d = await participant(D, 'MAN', { optIn: false });
      await trust(b, m, 'MATCHMAKER');
      await trust(d, m, 'MATCHMAKER');
      const refs = (await m.a.get('/introduction-proposals/people').expect(200)).body.map((x: { ref: string }) => x.ref);
      const created = await m.a.post('/introduction-proposals', { people: refs }).expect(201);
      expect(created.body.checkIn).toBeNull(); // not while it's running
      const [ib] = await intros(b);
      await m.a.post(`/introduction-proposals/${created.body.id}/check-in`).expect(409);
      await d.a.post(`/introductions/${ib!.id}/approve`).expect(200);
      await b.a.post(`/introductions/${ib!.id}/${answer}`).expect(200);
      return { m, b, d, proposalId: created.body.id as string };
    }

    it('a matched pair can say yes to "Can I check in?" and join a group chat; a no is never shown', async () => {
      const { m, b, d, proposalId } = await suggested('approve');
      const list = (await m.a.get('/introduction-proposals').expect(200)).body;
      expect(list[0].checkIn).toEqual({ open: null, nextAt: null });

      const { conversationId } = (await m.a.post(`/introduction-proposals/${proposalId}/check-in`).expect(200)).body;
      // Asking again opens the same chat.
      expect((await m.a.post(`/introduction-proposals/${proposalId}/check-in`).expect(200)).body.conversationId).toBe(conversationId);
      const waiting = (await m.a.get(`/conversations/${conversationId}/messages`).expect(200)).body;
      expect(waiting).toMatchObject({ kind: 'CHECK_IN', name: `${first(B)} & ${first(D)}`, canSend: false, checkIn: { mine: true, waiting: true, people: [] } });
      expect(waiting.messages.map((x: { text: string }) => x.text)).toEqual(['Can I check in?']);

      const [req] = (await b.a.get('/conversations/check-ins').expect(200)).body;
      expect(req).toMatchObject({ fromName: first(M), withName: first(D) });
      // Nobody else can read it before they say yes.
      await b.a.get(`/conversations/${conversationId}/messages`).expect(404);

      const [dReq] = (await d.a.get('/conversations/check-ins').expect(200)).body;
      await d.a.post(`/conversations/check-ins/${dReq.id}/decline`).expect(204);
      expect((await b.a.post(`/conversations/check-ins/${req.id}/accept`).expect(200)).body.conversationId).toBe(conversationId);
      await d.a.post(`/conversations/check-ins/${dReq.id}/accept`).expect(409); // a no stays a no
      await d.a.get(`/conversations/${conversationId}/messages`).expect(404);

      const open = (await m.a.get(`/conversations/${conversationId}/messages`).expect(200)).body;
      expect(open.checkIn).toMatchObject({ waiting: false, expiresAt: null, people: [first(B)] });
      expect(JSON.stringify(open)).not.toMatch(/DECLINED|not now/i);

      await m.a.post(`/conversations/${conversationId}/agree`).expect(200);
      await m.a.post(`/conversations/${conversationId}/messages`, { text: 'How did the first date go?' }).expect(201);
      const seen = (await b.a.get(`/conversations/${conversationId}/messages`).expect(200)).body;
      expect(seen).toMatchObject({ kind: 'CHECK_IN', name: first(M), checkIn: { mine: false, people: [first(M)] } });
      expect(seen.messages.at(-1)).toMatchObject({ text: 'How did the first date go?', senderName: first(M), mine: false });

      // A block between the two ends it for everyone.
      const [intro] = await intros(b);
      await b.a.post(`/introductions/${intro!.id}/block`).expect(204);
      const after = (await m.a.get(`/conversations/${conversationId}/messages`).expect(200)).body;
      expect(after.state).toBe('UNAVAILABLE');
      // A stranger with every id in this world gets nothing (OWASP API1, ADR 0050).
      expect(await probeAsStranger(ctx)).toMatchObject({ hits: [], unchecked: [] });
    });

    it('looks the same to the matchmaker when they never matched, and closes after 24 hours', async () => {
      const { m, b, d, proposalId } = await suggested('decline');
      const list = (await m.a.get('/introduction-proposals').expect(200)).body;
      expect(list[0].checkIn).toEqual({ open: null, nextAt: null });
      const { conversationId } = (await m.a.post(`/introduction-proposals/${proposalId}/check-in`).expect(200)).body;
      const waiting = (await m.a.get(`/conversations/${conversationId}/messages`).expect(200)).body;
      expect(waiting).toMatchObject({ kind: 'CHECK_IN', name: `${first(B)} & ${first(D)}`, canSend: false, checkIn: { mine: true, waiting: true, people: [] } });
      // Nobody who wasn't introduced is ever asked.
      expect((await b.a.get('/conversations/check-ins').expect(200)).body).toEqual([]);
      expect((await d.a.get('/conversations/check-ins').expect(200)).body).toEqual([]);

      await ctx.prisma.conversation.update({ where: { id: conversationId }, data: { expiresAt: new Date(Date.now() - 1000) } });
      const ended = (await m.a.get(`/conversations/${conversationId}/messages`).expect(200)).body;
      expect(ended).toMatchObject({ state: 'ENDED', stateMessage: 'This check-in has closed. You can ask again anytime.', canSend: false });
      const again = await m.a.post(`/introduction-proposals/${proposalId}/check-in`).expect(429);
      expect(again.body.code).toBe('CHECK_IN_LIMIT');
      expect((await m.a.get('/introduction-proposals').expect(200)).body[0].checkIn.nextAt).toEqual(expect.any(String));
      expect((await ctx.app.get(MaintenanceService).run()).checkInsClosed).toBe(1);
      // Someone who didn't start it can't ask.
      await b.a.post(`/introduction-proposals/${proposalId}/check-in`).expect(404);
    });
  });

  // ─── Cross-network referrals (CLAUDE.md §6.10 B, D; §14 E2E 4) ─────────────

  describe('network referrals', () => {
    async function referralSetup() {
      const a = await matchmaker(A);
      const c = await matchmaker(C);
      const b = await participant(B, 'WOMAN', { optIn: false });
      const d = await participant(D, 'MAN', { optIn: false });
      const grant = await trust(b, a, 'TRUSTED_MATCHMAKER');
      await trust(d, c, 'MATCHMAKER');
      return { a, c, b, d, grant };
    }

    it('A refers B to C; C sees only an anonymous preview and suggests D; B and D decide', async () => {
      const { a, c, b, d, grant } = await referralSetup();
      const created = await a.a
        .post('/network-referrals', {
          trustId: grant,
          note: 'She is lovely — anyone in your circle?',
        })
        .expect(201);
      expect(created.body.referral).toMatchObject({ subjectName: B.name, status: 'SENT' });
      const token = (created.body.link as string).split('/r/')[1]!;
      expect(await ctx.prisma.networkReferral.count({ where: { tokenHash: token } })).toBe(0);

      // The link opened by its sender or by B is useless.
      expect((await a.a.post('/network-referrals/view', { token }).expect(422)).body.code).toBe(
        'REFERRAL_SELF',
      );
      await b.a.post('/network-referrals/view', { token }).expect(404);

      const viewed = await c.a.post('/network-referrals/view', { token }).expect(200);
      expect(viewed.body).toMatchObject({ fromName: A.name, about: [], status: 'PENDING' });
      const accepted = await c.a.post('/network-referrals/accept', { token }).expect(200);
      expect(accepted.body.status).toBe('EXPLORING');
      expect(accepted.body.about).toContainEqual({
        label: 'Looking for',
        value: expect.any(String),
      });
      expect(JSON.stringify(accepted.body)).not.toContain(B.name);
      expect(JSON.stringify(accepted.body)).not.toContain(B.e164);
      await c.a.post('/network-referrals/accept', { token }).expect(404); // single use

      const sent = (await a.a.get('/network-referrals').expect(200)).body.sent;
      expect(sent[0]).toMatchObject({ status: 'OPENED', recipientName: C.name });

      const dRef = (await c.a.get('/introduction-proposals/people').expect(200)).body[0].ref;
      await c.a
        .post(`/network-referrals/${accepted.body.id}/suggest`, {
          ref: dRef,
          note: 'Worth a chat.',
        })
        .expect(200);
      expect((await a.a.get('/network-referrals').expect(200)).body.sent[0].status).toBe(
        'SUGGESTED',
      );

      const [ib] = await intros(b);
      const [idd] = await intros(d);
      expect(ib!.id).toBe(idd!.id);
      const row = await ctx.prisma.introductionProposal.findUniqueOrThrow({
        where: { id: ib!.id },
        include: { facilitators: true },
      });
      expect(row.type).toBe('NETWORK_REFERRAL');
      expect(row.facilitators.map((f) => f.role).sort()).toEqual(['FACILITATOR', 'INITIATOR']);

      // Each matchmaker sees only the name they already know.
      const aList = (await a.a.get('/introduction-proposals').expect(200)).body[0];
      expect([...aList.people].sort()).toEqual([B.name, OTHER_CIRCLE].sort());
      const cList = (await c.a.get('/introduction-proposals').expect(200)).body[0];
      expect([...cList.people].sort()).toEqual([D.name, OTHER_CIRCLE].sort());

      // Neither participant learns about the other matchmaker's network before approval.
      const bDetail = await b.a.get(`/introductions/${ib!.id}`).expect(200);
      expect(JSON.stringify(bDetail.body)).not.toMatch(new RegExp(`${C.name}|${D.name}`));

      await b.a.post(`/introductions/${ib!.id}/approve`).expect(200);
      await d.a.post(`/introductions/${ib!.id}/approve`).expect(200);
      expect((await intros(b))[0]!.stage).toBe('INTRODUCED');
      // Intermediaries never gain access to the introduction.
      await a.a.get(`/introductions/${ib!.id}`).expect(404);
      await c.a.get(`/introductions/${ib!.id}`).expect(404);
      expect((await a.a.get('/introduction-proposals').expect(200)).body[0].status).toBe('CLOSED');
      // A stranger with every id in this world gets nothing (OWASP API1, ADR 0050).
      expect(await probeAsStranger(ctx)).toMatchObject({ hits: [], unchecked: [] });
    });

    it('requires the TRUSTED_MATCHMAKER level, and C cannot suggest B to B', async () => {
      const a = await matchmaker(A);
      const c = await matchmaker(C);
      const b = await participant(B, 'WOMAN', { optIn: false });
      const low = await trust(b, a, 'MATCHMAKER');
      await a.a.post('/network-referrals', { trustId: low }).expect(422);
      await c.a.post('/network-referrals', { trustId: low }).expect(422);

      await b.a.patch(`/trusted-circle/${low}`, { permission: 'TRUSTED_MATCHMAKER' }).expect(200);
      const created = await a.a.post('/network-referrals', { trustId: low }).expect(201);
      const token = (created.body.link as string).split('/r/')[1]!;
      const acc = await c.a.post('/network-referrals/accept', { token }).expect(200);
      await trust(b, c, 'MATCHMAKER');
      const bRef = (await c.a.get('/introduction-proposals/people').expect(200)).body[0].ref;
      const res = await c.a
        .post(`/network-referrals/${acc.body.id}/suggest`, { ref: bRef })
        .expect(422);
      expect(res.body.code).toBe('SAME_PERSON');
    });

    it('can be passed on once (multi-party), recording every facilitator', async () => {
      const { a, c, b, grant } = await referralSetup();
      const e = await matchmaker(E);
      const f = await participant(F, 'MAN', { optIn: false });
      await trust(f, e, 'MATCHMAKER');
      const created = await a.a.post('/network-referrals', { trustId: grant }).expect(201);
      const acc = await c.a
        .post('/network-referrals/accept', { token: created.body.link.split('/r/')[1] })
        .expect(200);
      const fwd = await c.a.post(`/network-referrals/${acc.body.id}/forward`, {}).expect(200);
      const eAcc = await e.a
        .post('/network-referrals/accept', { token: fwd.body.link.split('/r/')[1] })
        .expect(200);
      expect(eAcc.body.fromName).toBe(C.name);
      await e.a.post(`/network-referrals/${eAcc.body.id}/forward`, {}).expect(422);

      const fRef = (await e.a.get('/introduction-proposals/people').expect(200)).body[0].ref;
      await e.a.post(`/network-referrals/${eAcc.body.id}/suggest`, { ref: fRef }).expect(200);
      const row = await ctx.prisma.introductionProposal.findFirstOrThrow({
        include: { facilitators: true },
      });
      expect(row.type).toBe('MULTI_PARTY_INTRODUCTION');
      const roles = Object.fromEntries(row.facilitators.map((x) => [x.userId, x.role]));
      expect(roles).toEqual({
        [await userId(A)]: 'INITIATOR',
        [await userId(C)]: 'REFERRING_MATCHMAKER',
        [await userId(E)]: 'FACILITATOR',
      });
      expect((await intros(b))[0]!.stage).toBe('AWAITING_YOU');
      // C's own referral is concluded too.
      expect((await c.a.get('/network-referrals').expect(200)).body.received[0].status).toBe(
        'SUGGESTED',
      );
    });

    it('stops at once when B removes A from their Trusted Circle', async () => {
      const { a, c, b, grant } = await referralSetup();
      const created = await a.a.post('/network-referrals', { trustId: grant }).expect(201);
      const token = created.body.link.split('/r/')[1];
      const acc = await c.a.post('/network-referrals/accept', { token }).expect(200);
      const circle = (await b.a.get('/trusted-circle').expect(200)).body.members as {
        id: string;
        name: string;
      }[];
      await b.a.del(`/trusted-circle/${circle.find((x) => x.name === A.name)!.id}`).expect(204);
      const rec = (await c.a.get('/network-referrals').expect(200)).body.received[0];
      expect(rec).toMatchObject({ status: 'REVOKED', about: [] });
      await c.a
        .post(`/network-referrals/${acc.body.id}/suggest`, {
          ref: 'trust:00000000-0000-0000-0000-000000000000',
        })
        .expect(409);
      expect((await a.a.get('/network-referrals').expect(200)).body.sent[0].status).toBe('CLOSED');
    });

    it('the referrer can revoke, and the recipient can decline without the referrer learning why', async () => {
      const { a, c, grant } = await referralSetup();
      const r1 = await a.a.post('/network-referrals', { trustId: grant }).expect(201);
      await a.a.post(`/network-referrals/${r1.body.referral.id}/revoke`).expect(204);
      await c.a
        .post('/network-referrals/view', { token: r1.body.link.split('/r/')[1] })
        .expect(404);
      await c.a.post(`/network-referrals/${r1.body.referral.id}/revoke`).expect(404);

      const r2 = await a.a.post('/network-referrals', { trustId: grant }).expect(201);
      const acc = await c.a
        .post('/network-referrals/accept', { token: r2.body.link.split('/r/')[1] })
        .expect(200);
      await c.a.post(`/network-referrals/${acc.body.id}/decline`).expect(200);
      const sent = (await a.a.get('/network-referrals').expect(200)).body.sent;
      expect(sent.map((s: { status: string }) => s.status)).toEqual(['CLOSED', 'CLOSED']);
    });

    it('a participant can ask a trusted matchmaker for help (PARTICIPANT_REQUESTED)', async () => {
      const { c, b, d } = await referralSetup();
      await trust(b, c, 'TRUSTED_MATCHMAKER');
      const circle = (await b.a.get('/trusted-circle').expect(200)).body.members as {
        id: string;
        name: string;
      }[];
      const memberId = circle.find((x) => x.name === C.name)!.id;
      await b.a
        .post('/network-referrals/requests', { memberId, note: 'Help me find someone kind.' })
        .expect(201);
      const received = (await c.a.get('/network-referrals').expect(200)).body.received;
      expect(received).toHaveLength(1);
      expect(received[0]).toMatchObject({
        kind: 'PARTICIPANT_REQUEST',
        fromName: B.name,
        status: 'EXPLORING',
      });
      const people = (await c.a.get('/introduction-proposals/people').expect(200)).body as {
        ref: string;
        name: string;
      }[];
      const dRef = people.find((x) => x.name === D.name)!.ref;
      await c.a.post(`/network-referrals/${received[0].id}/suggest`, { ref: dRef }).expect(200);
      const row = await ctx.prisma.introductionProposal.findFirstOrThrow({
        include: { facilitators: true },
      });
      expect(row.type).toBe('PARTICIPANT_REQUESTED');
      expect(row.facilitators.map((f) => f.role)).toEqual(['FACILITATOR']);
      expect((await intros(d))[0]!.stage).toBe('AWAITING_YOU');
    });
  });

  // ─── Admin (CLAUDE.md §5.4, §6.13) ────────────────────────────────────────

  describe('administration', () => {
    it('shows provenance without personal data to operations admins only, and audits access', async () => {
      const b = await participant(B, 'WOMAN');
      await participant(D, 'MAN');
      const ops = await matchmaker(O);
      await ops.a.get('/admin/introductions').expect(403);
      await ops.a.post('/admin/matching/run').expect(403);
      await b.a.get('/admin/network-referrals').expect(403);
      await ctx.prisma.userRole.create({
        data: { userId: await userId(O), role: 'OPERATIONS_ADMIN' },
      });

      const viewed = () =>
        ctx.prisma.auditLog.count({ where: { action: 'admin.introductions_viewed' } });
      const before = await viewed(); // audit_logs is append-only and survives resets
      const run = await ops.a.post('/admin/matching/run').expect(200);
      expect(run.body.proposed).toBe(1);
      const list = await ops.a.get('/admin/introductions').expect(200);
      expect(list.body[0]).toMatchObject({
        type: 'PLATFORM_DISCOVERED',
        status: 'AWAITING_RESPONSES',
      });
      const text = JSON.stringify(list.body);
      expect(text).not.toMatch(new RegExp(`${B.name}|${D.name}|reasons|Yaba`));
      expect(await viewed()).toBe(before + 1);
      // Admins cannot answer for anyone: a staff account can't reach member routes at all.
      await ops.a.post(`/introductions/${list.body[0].id}/approve`).expect(403);
    });
  });
});
