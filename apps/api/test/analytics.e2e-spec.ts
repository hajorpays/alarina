import { MatchingService } from '../src/matching/matching.service';
import {
  api,
  codeFrom,
  createTestApp,
  H,
  onboard,
  resetDb,
  signInNamed,
  type TestContext,
} from './helpers';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 800 00${String(n).padStart(2, '0')}`,
  e164: `+23480380000${String(n).padStart(2, '0')}`,
  name,
});
const A = p(1, 'Adunni'); // matchmaker
const X = p(2, 'Xavier'); // unrelated matchmaker
const B = p(3, 'Bisola');
const D = p(4, 'Dayo');
const N = p(5, 'Nkem'); // analyst
const S = p(6, 'Seun'); // support agent
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

type Api = ReturnType<typeof api>;

describe('Pilot analytics (ADR 0018)', () => {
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

  async function staff(who: Person, role: string): Promise<Api> {
    const cookie = await signInNamed(ctx, who.phone, who.e164, who.name);
    await ctx.prisma.userRole.create({ data: { userId: await userId(who), role: role as never } });
    return api(ctx, cookie);
  }

  async function nominate(mm: Api, who: Person) {
    const res = await mm
      .post('/nominations', {
        nomineeName: who.name,
        phone: who.phone,
        relationship: 'FRIEND',
        channel: 'WHATSAPP_LINK',
      })
      .expect(201);
    return (res.body.share.link as string).split('/i/')[1]!;
  }

  async function accept(token: string, who: Person): Promise<string> {
    await ctx.http().post('/api/v1/invitations/accept/code').set(H).send({ token }).expect(202);
    const res = await ctx
      .http()
      .post('/api/v1/invitations/accept')
      .set(H)
      .send({ token, code: codeFrom(ctx, who.e164), acceptTerms: true, confirmAdult: true })
      .expect(200);
    const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? [])[0]!.split(';')[0]!;
    await api(ctx, cookie).patch('/auth/me', { preferredName: who.name }).expect(200);
    return cookie;
  }

  async function activate(cookie: string, gender: 'WOMAN' | 'MAN'): Promise<Api> {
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
    return a;
  }

  async function introduce(b: Api, d: Api) {
    expect((await engine.tick()).proposed).toBe(1);
    const [intro] = (await b.get('/introductions').expect(200)).body as { id: string }[];
    await b.get(`/introductions/${intro!.id}`).expect(200);
    await d.get(`/introductions/${intro!.id}`).expect(200);
    await b.post(`/introductions/${intro!.id}/approve`).expect(200);
    await d.post(`/introductions/${intro!.id}/approve`).expect(200);
  }

  it('measures the funnel from nomination to introduction across unrelated networks', async () => {
    const a = api(ctx, await signInNamed(ctx, A.phone, A.e164, A.name));
    const x = api(ctx, await signInNamed(ctx, X.phone, X.e164, X.name));
    const tb = await nominate(a, B);
    const td = await nominate(x, D);
    // A third nomination that is declined.
    const tDeclined = await nominate(a, p(9, 'Ife'));
    await ctx.http().post('/api/v1/invitations/decline').set(H).send({ token: tDeclined });
    const b = await activate(await accept(tb, B), 'WOMAN');
    const d = await activate(await accept(td, D), 'MAN');
    await introduce(b, d);

    const analyst = await staff(N, 'ANALYST');
    const before = await ctx.prisma.auditLog.count({ where: { action: 'analytics.viewed' } });
    const r = (await analyst.get('/admin/analytics').expect(200)).body;

    expect(r.acquisition.nominations).toEqual({ status: 'OK', value: 3 });
    expect(r.acquisition.matchmakersRecruited.value).toBe(2);
    expect(r.acquisition.repeatMatchmakers).toMatchObject({ numerator: 1, denominator: 2 });
    expect(r.acquisition.invitationAcceptance).toMatchObject({
      numerator: 2,
      denominator: 3,
      hypothesis: { min: 0.35, max: 0.45 },
    });
    expect(r.acquisition.marketingSpend).toEqual({ status: 'NOT_TRACKED', value: null });
    expect(r.acquisition.referralAcceptance).toMatchObject({ status: 'NO_DATA', rate: null });

    expect(r.participation.onboardingCompletionAfterAcceptance).toMatchObject({
      numerator: 2,
      denominator: 2,
      rate: 1,
    });
    expect(r.participation.activeEligibleParticipants.value).toBe(2);
    // Two people: every breakdown cell is suppressed.
    expect(r.participation.byAgeBand.suppressed).toBe(true);
    expect(r.participation.byState.cells.every((c: { count: number | null }) => !c.count)).toBe(
      true,
    );

    expect(r.trust.verificationCompletion).toMatchObject({ numerator: 2, denominator: 2 });
    const platform = r.introductions.byType.find(
      (t: { type: string }) => t.type === 'PLATFORM_DISCOVERED',
    );
    expect(platform.offered.value).toBe(1);
    expect(platform.mutualApproval).toMatchObject({ numerator: 1, denominator: 1 });
    expect(r.introductions.platformCandidatesGenerated.value).toBe(1);
    expect(r.introductions.platformCandidatesAcrossNetworks.value).toBe(1); // A and X unrelated
    expect(r.introductions.participantsOffered).toMatchObject({ numerator: 2, denominator: 2 });
    expect(r.introductions.timeToFirstIntroduction).toMatchObject({ status: 'OK', sample: 2 });
    expect(r.introductions.conversationsOpened.value).toBe(1);
    // Feedback is tracked (ADR 0020); none was given here, so it is zero, not missing.
    expect(r.safety.userFeedback).toEqual({ status: 'OK', value: 0 });

    // Aggregates only: no ids, names or phone numbers anywhere in the report.
    const text = JSON.stringify(r);
    expect(text).not.toMatch(UUID);
    for (const who of [A, X, B, D]) expect(text).not.toContain(who.name);
    expect(text).not.toMatch(/0803|\+234/);

    expect(await ctx.prisma.auditLog.count({ where: { action: 'analytics.viewed' } })).toBe(
      before + 1,
    );
  });

  it('shows breakdown cells once they reach the minimum size', async () => {
    const names = ['Amaka', 'Bayo', 'Chioma', 'Dapo', 'Ebere', 'Funke'];
    const people = names.map((name, i) => p(21 + i, name));
    for (const [i, who] of people.entries()) {
      await activate(
        await signInNamed(ctx, who.phone, who.e164, who.name),
        i % 2 ? 'MAN' : 'WOMAN',
      );
    }
    const analyst = await staff(N, 'ANALYST');
    const r = (await analyst.get('/admin/analytics').expect(200)).body;
    expect(r.participation.activeEligibleParticipants.value).toBe(6);
    const cell = (b: { cells: { key: string; count: number | null }[] }, key: string) =>
      b.cells.find((c) => c.key === key)?.count;
    expect(cell(r.participation.byState, 'LAGOS')).toBe(6);
    expect(cell(r.participation.byIntention, 'SERIOUS_RELATIONSHIP')).toBe(6);
    expect(cell(r.participation.byAgeBand, '30–34')).toBe(6);
  });

  it('is limited to analysts and super admins, and validates the window', async () => {
    const plain = api(ctx, await signInNamed(ctx, B.phone, B.e164, B.name));
    await plain.get('/admin/analytics').expect(403);
    await (await staff(S, 'SUPPORT_AGENT')).get('/admin/analytics').expect(403);
    await (await staff(X, 'OPERATIONS_ADMIN')).get('/admin/analytics').expect(403);
    await (await staff(A, 'SUPER_ADMIN')).get('/admin/analytics').expect(200);
    await ctx.http().get('/api/v1/admin/analytics').expect(401);

    const analyst = await staff(N, 'ANALYST');
    await analyst.get('/admin/analytics?from=2026-01-01&to=2026-01-31').expect(200);
    await analyst.get('/admin/analytics?from=2026-02-30').expect(400);
    await analyst.get('/admin/analytics?from=2026-03-01&to=2026-02-01').expect(400);
    await analyst.get('/admin/analytics?from=2024-01-01&to=2026-01-01').expect(400);
    await analyst.get('/admin/analytics?userId=x').expect(400); // unknown params rejected
  });
});
