import { PausesService } from '../src/operations/pauses.service';
import { MatchingService } from '../src/matching/matching.service';
import { fakeJpeg } from './jpeg-fixtures';
import { api, createTestApp, givePlus, H, onboard, resetDb, signInNamed, type TestContext } from './helpers';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 910 00${String(n).padStart(2, '0')}`,
  e164: `+23480391000${String(n).padStart(2, '0')}`,
  name,
});
const W = p(1, 'Funke'); // a newcomer who knows nobody
const M = p(2, 'Emeka'); // an unrelated newcomer
const W2 = p(3, 'Sade'); // another woman (not a fit for Funke, who looks for men)
const M2 = p(4, 'Tayo'); // a man who stays closed

type Api = ReturnType<typeof api>;
interface Who {
  cookie: string;
  a: Api;
  id: string;
}

/** Open singles (ADR 0034): a required photo, and Discover for people who chose to be open. */
describe('Open singles', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = 'WOMAN:MAN,MAN:WOMAN';
    process.env.REQUIRE_ID_VERIFICATION = 'false';
    process.env.REQUIRE_PHOTO = 'true';
    process.env.PLATFORM_PROPOSALS = 'false';
    ctx = await createTestApp();
  });
  afterAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = '';
    process.env.REQUIRE_ID_VERIFICATION = 'true';
    process.env.REQUIRE_PHOTO = 'false';
    process.env.PLATFORM_PROPOSALS = 'true';
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
  });

  async function person(who: Person, opts: { face?: boolean } = {}): Promise<Who> {
    const cookie = await signInNamed(ctx, who.phone, who.e164, who.name, opts);
    const id = (await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: who.name } })).id;
    return { cookie, a: api(ctx, cookie), id };
  }

  const upload = (who: Who, position = 0) =>
    ctx.http().put(`/api/v1/participants/me/photos/${position}`).set(H).set('Cookie', who.cookie).set('Content-Type', 'image/jpeg').send(fakeJpeg(1080, 1350));

  const photo = (viewer: Who, subject: Who) => ctx.http().get(`/api/v1/people/${subject.id}/photos/0`).set(H).set('Cookie', viewer.cookie);

  /** Set up, with a photo, active; `open` also turns on being open. */
  async function single(who: Person, gender: 'WOMAN' | 'MAN', open = true): Promise<Who> {
    const w = await person(who);
    await onboard(ctx, w.cookie);
    await w.a.patch('/participants/me/preferences', { partnerAreas: [], dealBreakers: [] }).expect(200);
    await w.a.patch('/participants/me/basics', { gender, seekingGender: gender === 'WOMAN' ? 'MAN' : 'WOMAN' }).expect(200);
    await upload(w).expect(200);
    await w.a.post('/participants/me/activate').expect(200);
    if (open) await w.a.post('/matching/preferences', { action: 'OPT_IN' }).expect(200);
    return w;
  }

  const discover = async (who: Who) => (await who.a.get('/discover').expect(200)).body as { open: boolean; cards: { userId: string; circleId: string | null; vouch: string }[] };

  it('needs a photo to finish setup, and to be open', async () => {
    // An account from before ADR 0069, with no photo yet.
    const w = await person(W, { face: false });
    await onboard(ctx, w.cookie);
    await w.a.patch('/participants/me/basics', { gender: 'WOMAN', seekingGender: 'MAN' }).expect(200);
    expect((await w.a.get('/participants/me').expect(200)).body.missing).toContain('photos');
    const res = await w.a.post('/participants/me/activate').expect(422);
    expect(res.body).toMatchObject({ code: 'ONBOARDING_INCOMPLETE', missing: ['photos'] });
    await upload(w).expect(200);
    expect((await w.a.get('/participants/me').expect(200)).body.missing).toEqual([]);
    await w.a.post('/participants/me/activate').expect(200);

    // Deleting every photo afterwards means you can't (re)turn on being open.
    await w.a.del('/participants/me/photos/0').expect(200);
    expect((await w.a.post('/matching/preferences', { action: 'OPT_IN' }).expect(409)).body.code).toBe('PHOTO_REQUIRED');
  });

  it('shows open singles who fit to each other, with no circle or friend in common', async () => {
    const w = await single(W, 'WOMAN');
    const m = await single(M, 'MAN');

    const dw = await discover(w);
    expect(dw.open).toBe(true);
    expect(dw.cards.map((c) => c.userId)).toEqual([m.id]);
    expect(dw.cards[0]).toMatchObject({ circleId: null, vouch: 'Open on MyAlárinà' });
    expect((await discover(m)).cards.map((c) => c.userId)).toEqual([w.id]);
    await photo(w, m).expect(200);
    await photo(m, w).expect(200);
    // Only the main photo and the ones chosen for Discover.
    await upload(m, 1).expect(200);
    await m.a.put('/participants/me/photos/1/discover', { on: false }).expect(200);
    await ctx.http().get(`/api/v1/people/${m.id}/photos/1`).set(H).set('Cookie', w.cookie).expect(404);
  });

  it('"Active recently" is coarse, two-way and can be hidden (ADR 0081)', async () => {
    const w = await single(W, 'WOMAN');
    const m = await single(M, 'MAN');
    type Card = { userId: string; active?: string | null };
    const card = async (who: Who) => ((await who.a.get('/discover').expect(200)).body.cards as Card[])[0]!;
    // Both just used the app.
    expect((await card(w)).active).toBe('TODAY');
    // Never a time or a timestamp on the card.
    expect(JSON.stringify(await card(w))).not.toMatch(/lastSeen|\d{4}-\d{2}-\d{2}T/);

    // Hiding yours hides it from others, and theirs from you.
    expect((await w.a.get('/discover/activity').expect(200)).body).toEqual({ show: true });
    await w.a.put('/discover/activity', { show: false }).expect(200);
    expect((await card(m)).active ?? null).toBeNull();
    expect((await card(w)).active ?? null).toBeNull();
    await w.a.put('/discover/activity', { show: true }).expect(200);
    expect((await card(m)).active).toBe('TODAY');

    // Three days ago: "this week"; ten days ago: nothing (their session ends, so they aren't used after this).
    await ctx.prisma.session.updateMany({ where: { userId: m.id }, data: { lastSeenAt: new Date(Date.now() - 3 * 86_400_000) } });
    expect((await card(w)).active).toBe('WEEK');
    await ctx.prisma.session.updateMany({ where: { userId: m.id }, data: { lastSeenAt: new Date(Date.now() - 10 * 86_400_000) } });
    expect((await card(w)).active ?? null).toBeNull();
  });

  it('is two-way: closed people neither see nor are seen, and non-fits never appear', async () => {
    const w = await single(W, 'WOMAN');
    const closed = await single(M2, 'MAN', false);
    const w2 = await single(W2, 'WOMAN');

    expect((await discover(w)).cards).toEqual([]); // the only man is closed; Sade is not who she looks for
    const dc = await discover(closed);
    expect(dc.open).toBe(false);
    expect(dc.cards).toEqual([]);
    await photo(closed, w).expect(404);
    await photo(w, closed).expect(404);
    await photo(w, w2).expect(404);
    // Acting on someone you can't see is a plain 404.
    await closed.a.post(`/discover/${w.id}`, { action: 'INTERESTED' }).expect(404);
    await w.a.post(`/discover/${w2.id}`, { action: 'INTERESTED' }).expect(404);
  });

  it('a mutual "Interested" opens a chat as an open match', async () => {
    const w = await single(W, 'WOMAN');
    const m = await single(M, 'MAN');

    const first = (await w.a.post(`/discover/${m.id}`, { action: 'INTERESTED' }).expect(200)).body;
    expect(first.matched).toBe(false);
    expect((await discover(w)).cards).toEqual([]);
    await givePlus(ctx, m.id); // the Likes list is Plus (ADR 0065)
    const incoming = (await m.a.get('/interests').expect(200)).body;
    expect(incoming).toHaveLength(1);
    expect(incoming[0]).toMatchObject({ source: 'OPEN', circleName: 'Open on MyAlárinà' });

    const yes = (await m.a.post(`/discover/${w.id}`, { action: 'INTERESTED' }).expect(200)).body;
    expect(yes.matched).toBe(true);
    expect(yes.conversationId).toBeTruthy();
    const proposal = await ctx.prisma.introductionProposal.findUniqueOrThrow({ where: { id: yes.proposalId }, include: { facilitators: true } });
    expect(proposal).toMatchObject({ type: 'OPEN_MATCH', status: 'CONFIRMED' });
    expect(proposal.facilitators).toEqual([]);
    const intro = (await w.a.get(`/introductions/${yes.proposalId}`).expect(200)).body;
    expect(intro.source).toBe('Met on MyAlárinà');
  });

  it('"Not now" stays private, can be taken back, and a reply works from Interested too', async () => {
    const w = await single(W, 'WOMAN');
    const m = await single(M, 'MAN');
    // The Likes list and undo are Plus (ADR 0065).
    await givePlus(ctx, w.id);
    await givePlus(ctx, m.id);

    await w.a.post(`/discover/${m.id}`, { action: 'NOT_NOW' }).expect(200);
    expect((await discover(w)).cards).toEqual([]);
    expect((await m.a.get('/interests').expect(200)).body).toEqual([]);
    expect((await w.a.get('/discover/not-now').expect(200)).body.map((c: { userId: string }) => c.userId)).toEqual([m.id]);
    await w.a.post(`/discover/${m.id}/undo`).expect(204);
    expect((await discover(w)).cards.map((c) => c.userId)).toEqual([m.id]);

    await m.a.post(`/discover/${w.id}`, { action: 'INTERESTED' }).expect(200);
    const [i] = (await w.a.get('/interests').expect(200)).body;
    const res = (await w.a.post(`/interests/${i.id}/respond`, { accept: true }).expect(200)).body;
    expect(res.matched).toBe(true);
  });

  it('stops at once when someone stops being open, pauses or blocks', async () => {
    const w = await single(W, 'WOMAN');
    const m = await single(M, 'MAN');

    await m.a.post('/matching/preferences', { action: 'PAUSE', pauseDays: 14 }).expect(200);
    expect((await discover(w)).cards).toEqual([]);
    await photo(w, m).expect(404);
    await m.a.post('/matching/preferences', { action: 'RESUME' }).expect(200);
    expect((await discover(w)).cards).toHaveLength(1);

    await m.a.post('/matching/preferences', { action: 'OPT_OUT' }).expect(200);
    expect((await discover(w)).cards).toEqual([]);
    await photo(w, m).expect(404);
    await w.a.post(`/discover/${m.id}`, { action: 'INTERESTED' }).expect(404);

    await m.a.post('/matching/preferences', { action: 'OPT_IN' }).expect(200);
    await ctx.prisma.block.create({ data: { blockerId: m.id, blockedId: w.id } });
    expect((await discover(w)).cards).toEqual([]);
    expect((await discover(m)).cards).toEqual([]);
    await photo(w, m).expect(404);
  });

  it('no longer sends anonymous platform proposals, and closes any still waiting', async () => {
    const w = await single(W, 'WOMAN');
    const m = await single(M, 'MAN');
    const [userAId, userBId] = [w.id, m.id].sort();
    const candidate = await ctx.prisma.matchCandidate.create({
      data: { userAId: userAId!, userBId: userBId!, engineVersion: 'test', score: 0.8, dimensions: {}, reasons: [], eligibility: {} },
    });
    await ctx.prisma.introductionProposal.create({
      data: {
        type: 'PLATFORM_DISCOVERED',
        status: 'AWAITING_RESPONSES',
        pairKey: `${userAId}:${userBId}`,
        candidateId: candidate.id,
        activatedAt: new Date(),
        expiresAt: new Date(Date.now() + 7 * 86_400_000),
        parties: { create: [{ userId: w.id }, { userId: m.id }] },
      },
    });
    const run = await ctx.app.get(MatchingService).tick();
    expect(run).toMatchObject({ ran: false, reason: 'PROPOSALS_OFF', proposed: 0 });
    // There's nothing to pause, so staff aren't shown a switch that would do nothing.
    expect((await ctx.app.get(PausesService).list()).map((p) => p.surface)).not.toContain('MATCHING_ENGINE');
    expect(await ctx.prisma.introductionProposal.count({ where: { status: 'AWAITING_RESPONSES' } })).toBe(0);
    // With the old one closed, they still find each other in Discover.
    expect((await discover(w)).cards.map((c) => c.userId)).toEqual([m.id]);
  });

  it('the App Store review world and real members never see or befriend each other', async () => {
    const w = await single(W, 'WOMAN');
    const m = await single(M, 'MAN');
    const demoMan = await single(M2, 'MAN');
    const demoWoman = await single(W2, 'WOMAN');
    await ctx.prisma.user.updateMany({ where: { id: { in: [demoMan.id, demoWoman.id] } }, data: { reviewDemo: true } });

    expect((await discover(w)).cards.map((c) => c.userId)).toEqual([m.id]);
    expect((await discover(demoWoman)).cards.map((c) => c.userId)).toEqual([demoMan.id]);
    expect((await discover(m)).cards.map((c) => c.userId)).toEqual([w.id]);

    // A friend code doesn't cross between them: it reads like a code that doesn't exist.
    const code = (await w.a.get('/friends/code').expect(200)).body.code as string;
    await demoWoman.a.post('/friends/requests', { code }).expect(404);
    expect(await ctx.prisma.friendship.count()).toBe(0);
  });
});
